import { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { streamChat, chatWithCsvTools, CODE_KEYWORDS } from '../services/gemini';
import { parseCsvToRows, executeTool, computeDatasetSummary, enrichWithEngagement, buildSlimCsv } from '../services/csvTools';
import {
  getSessions,
  createSession,
  deleteSession,
  saveMessage,
  loadMessages,
} from '../services/mongoApi';
import EngagementChart from './EngagementChart';
import './Chat.css';
import JSONUploader from './JSONUploader';
import JSONChip from './JSONChip';
import { generateImage } from '../services/imageGeneration';
import GeneratedImage from './GeneratedImage';
import { IMAGE_GENERATION_TOOL } from '../services/gemini';
import { calculateStats, parseDuration, formatNumber } from '../utils/stats';
import MetricTimeChart from './MetricTimeChart';
import VideoCard from './VideoCard';

// ── Helpers ───────────────────────────────────────────────────────────────────

const chatTitle = () => {
  const d = new Date();
  return `Chat · ${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
};

// Encode a string to base64 safely (handles unicode/emoji in tweet text etc.)
const toBase64 = (str) => {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
};

const parseCSV = (text) => {
  const lines = text.split('\n').filter((l) => l.trim());
  if (!lines.length) return null;
  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const rowCount = lines.length - 1;

  // Short human-readable preview (header + first 5 rows) for context
  const preview = lines.slice(0, 6).join('\n');

  // Full CSV as base64 — avoids ALL string-escaping issues in Python code execution
  // (tweet text with quotes, apostrophes, emojis, etc. all break triple-quoted strings)
  const raw = text.length > 500000 ? text.slice(0, 500000) : text;
  const base64 = toBase64(raw);
  const truncated = text.length > 500000;

  return { headers, rowCount, preview, base64, truncated };
};

// Extract plain text from a message (for history only — never returns base64)
const messageText = (m) => {
  if (m.parts) return m.parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n');
  return m.content || '';
};

// ── Structured part renderer (code execution responses) ───────────────────────

function StructuredParts({ parts }) {
  return (
    <>
      {parts.map((part, i) => {
        if (part.type === 'text' && part.text?.trim()) {
          return (
            <div key={i} className="part-text">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{part.text}</ReactMarkdown>
            </div>
          );
        }
        
        if (part.type === 'code') {
          return (
            <div key={i} className="part-code">
              <div className="part-code-header">
                <span className="part-code-lang">
                  {part.language === 'PYTHON' ? 'Python' : part.language}
                </span>
              </div>
              <pre className="part-code-body">
                <code>{part.code}</code>
              </pre>
            </div>
          );
        }
        if (part.type === 'result') {
          const ok = part.outcome === 'OUTCOME_OK';
          return (
            <div key={i} className="part-result">
              <div className="part-result-header">
                <span className={`part-result-badge ${ok ? 'ok' : 'err'}`}>
                  {ok ? '✓ Output' : '✗ Error'}
                </span>
              </div>
              <pre className="part-result-body">{part.output}</pre>
            </div>
          );
        }
        if (part.type === 'image') {
          return (
            <img
              key={i}
              src={`data:${part.mimeType};base64,${part.data}`}
              alt="Generated plot"
              className="part-image"
            />
          );
        }
        return null;
      })}
    </>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function Chat({ user, onLogout }) {
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [images, setImages] = useState([]);
  const [csvContext, setCsvContext] = useState(null);
  const [sessionCsvRows, setSessionCsvRows] = useState(null);
  const [sessionCsvHeaders, setSessionCsvHeaders] = useState(null);
  const [csvDataSummary, setCsvDataSummary] = useState(null);
  const [sessionSlimCsv, setSessionSlimCsv] = useState(null);
  const [streaming, setStreaming] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [channelData, setChannelData] = useState(null);
  const [channelFileName, setChannelFileName] = useState('');
  const [showJSONUploader, setShowJSONUploader] = useState(false);
  const [generatingImage, setGeneratingImage] = useState(false);

  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const abortRef = useRef(false);
  const fileInputRef = useRef(null);
  const justCreatedSessionRef = useRef(false);

  // Get username from user object
  const username = user?.username || '';
  const displayName = user?.firstName ? `${user.firstName} ${user.lastName}` : username;

  // Load saved YouTube channel data from localStorage
  useEffect(() => {
    const savedData = localStorage.getItem('youtube_channel_data');
    const savedFileName = localStorage.getItem('youtube_channel_filename');
    
    if (savedData && savedFileName) {
      try {
        setChannelData(JSON.parse(savedData));
        setChannelFileName(savedFileName);
      } catch (e) {
        console.error('Failed to load saved channel data:', e);
      }
    }
  }, []);

  // On login: load sessions from DB
  useEffect(() => {
    const init = async () => {
      const list = await getSessions(username);
      setSessions(list);
      setActiveSessionId('new');
    };
    init();
  }, [username]);

  useEffect(() => {
    if (!activeSessionId || activeSessionId === 'new') {
      setMessages([]);
      return;
    }
    if (justCreatedSessionRef.current) {
      justCreatedSessionRef.current = false;
      return;
    }
    setMessages([]);
    loadMessages(activeSessionId).then(setMessages);
  }, [activeSessionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!openMenuId) return;
    const handler = () => setOpenMenuId(null);
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [openMenuId]);

  // ── JSON Handling ───────────────────────────────────────────────────

  const handleJSONLoaded = (data, fileName) => {
    setChannelData(data);
    setChannelFileName(fileName);
    setShowJSONUploader(false);
    
    localStorage.setItem('youtube_channel_data', JSON.stringify(data));
    localStorage.setItem('youtube_channel_filename', fileName);
    
    const systemMsg = {
      id: `sys-${Date.now()}`,
      role: 'system',
      content: `📊 Loaded YouTube channel data: **${data.channelName}** with ${data.videos.length} videos. You can now ask Lisa about this data!`,
      timestamp: new Date().toISOString()
    };
    setMessages(prev => [...prev, systemMsg]);
    
    if (activeSessionId && activeSessionId !== 'new') {
      saveMessage(activeSessionId, 'system', systemMsg.content);
    }
  };
  
  const handleClearJSONData = () => {
    setChannelData(null);
    setChannelFileName('');
    localStorage.removeItem('youtube_channel_data');
    localStorage.removeItem('youtube_channel_filename');
  };
  
  const toggleJSONUploader = () => {
    setShowJSONUploader(prev => !prev);
  };

  // ── Tool Handlers ───────────────────────────────────────────────────

  // Task 4: Generate Image
  const handleGenerateImage = async (prompt, useAnchorImage = false) => {
    setGeneratingImage(true);
    
    const anchorImage = useAnchorImage 
      ? [...messages].reverse().find(m => m.images?.length > 0)?.images?.[0]
      : null;
  
    const result = await generateImage(prompt, anchorImage?.data);
  
    if (result.success) {
      const imageMsg = {
        id: `img-${Date.now()}`,
        role: 'model',
        content: `🎨 Generated image for: "${prompt}"`,
        timestamp: new Date().toISOString(),
        generatedImage: {
          url: result.imageUrl,
          prompt: result.prompt
        }
      };
      setMessages(prev => [...prev, imageMsg]);
    } else {
      const errorMsg = {
        id: `err-${Date.now()}`,
        role: 'model',
        content: `❌ Failed to generate image: ${result.error}`,
        timestamp: new Date().toISOString()
      };
      setMessages(prev => [...prev, errorMsg]);
    }
  
    setGeneratingImage(false);
  };

  // Task 5: Plot metric vs time
  const handlePlotMetric = (metric, videos) => {
    if (!videos || videos.length === 0) return;

    const chartMsg = {
      id: `chart-${Date.now()}`,
      role: 'model',
      content: `📊 Here's the ${metric} trend over time:`,
      timestamp: new Date().toISOString(),
      chart: {
        data: videos,
        metric: metric,
        title: `${metric} Over Time`
      }
    };
    
    setMessages(prev => [...prev, chartMsg]);
  };

  // Task 6: Play video
  const handlePlayVideo = (query) => {
    if (!channelData?.videos) return;

    let video = null;
    const videos = channelData.videos;
    const lowerQuery = query.toLowerCase();
    
    if (lowerQuery.includes('first') || lowerQuery.includes('1st')) {
      video = videos[0];
    } else if (lowerQuery.includes('last') || lowerQuery.includes('latest')) {
      video = videos[videos.length - 1];
    } else if (lowerQuery.includes('most viewed')) {
      video = [...videos].sort((a, b) => b.viewCount - a.viewCount)[0];
    } else if (lowerQuery.includes('most liked')) {
      video = [...videos].sort((a, b) => b.likeCount - a.likeCount)[0];
    } else {
      video = videos.find(v => v.title.toLowerCase().includes(lowerQuery));
    }

    if (video) {
      const videoMsg = {
        id: `video-${Date.now()}`,
        role: 'model',
        content: `🎬 Playing: "${video.title}"`,
        timestamp: new Date().toISOString(),
        video: video
      };
      setMessages(prev => [...prev, videoMsg]);
    } else {
      const errorMsg = {
        id: `err-${Date.now()}`,
        role: 'model',
        content: `❌ Couldn't find a video matching "${query}"`,
        timestamp: new Date().toISOString()
      };
      setMessages(prev => [...prev, errorMsg]);
    }
  };

  // Task 7: Compute statistics
  const handleComputeStats = (metric, videos) => {
    if (!videos || videos.length === 0) return;

    const values = videos.map(v => v[metric]).filter(v => !isNaN(v));
    const stats = calculateStats(values);

    const statsMsg = {
      id: `stats-${Date.now()}`,
      role: 'model',
      content: `📈 Statistics for **${metric}**:`,
      timestamp: new Date().toISOString(),
      stats: {
        metric,
        ...stats,
        count: values.length
      }
    };
    
    setMessages(prev => [...prev, statsMsg]);
  };

  // ── Session management ──────────────────────────────────────────────────────

  const handleNewChat = () => {
    setActiveSessionId('new');
    setMessages([]);
    setInput('');
    setImages([]);
    setCsvContext(null);
    setSessionCsvRows(null);
    setSessionCsvHeaders(null);
    setChannelData(null);
    setChannelFileName('');
  };

  const handleSelectSession = (sessionId) => {
    if (sessionId === activeSessionId) return;
    setActiveSessionId(sessionId);
    setInput('');
    setImages([]);
    setCsvContext(null);
    setSessionCsvRows(null);
    setSessionCsvHeaders(null);
  };

  const handleDeleteSession = async (sessionId, e) => {
    e.stopPropagation();
    setOpenMenuId(null);
    await deleteSession(sessionId);
    const remaining = sessions.filter((s) => s.id !== sessionId);
    setSessions(remaining);
    if (activeSessionId === sessionId) {
      setActiveSessionId(remaining.length > 0 ? remaining[0].id : 'new');
      setMessages([]);
    }
  };

  // ── File handling ───────────────────────────────────────────────────────────

  const fileToBase64 = (file) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result.split(',')[1]);
      r.onerror = reject;
      r.readAsDataURL(file);
    });

  const fileToText = (file) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsText(file);
    });

  const handleDrop = async (e) => {
    e.preventDefault();
    setDragOver(false);
    const files = [...e.dataTransfer.files];

    const csvFiles = files.filter((f) => f.name.endsWith('.csv') || f.type === 'text/csv');
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));

    if (csvFiles.length > 0) {
      const file = csvFiles[0];
      const text = await fileToText(file);
      const parsed = parseCSV(text);
      if (parsed) {
        setCsvContext({ name: file.name, ...parsed });
        const raw = parseCsvToRows(text);
        const { rows, headers } = enrichWithEngagement(raw.rows, raw.headers);
        setSessionCsvHeaders(headers);
        setSessionCsvRows(rows);
        setCsvDataSummary(computeDatasetSummary(rows, headers));
        setSessionSlimCsv(buildSlimCsv(rows, headers));
      }
    }

    if (imageFiles.length > 0) {
      const newImages = await Promise.all(
        imageFiles.map(async (f) => ({
          data: await fileToBase64(f),
          mimeType: f.type,
          name: f.name,
        }))
      );
      setImages((prev) => [...prev, ...newImages]);
    }
  };

  const handleFileSelect = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';

    const csvFiles = files.filter((f) => f.name.endsWith('.csv') || f.type === 'text/csv');
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));

    if (csvFiles.length > 0) {
      const text = await fileToText(csvFiles[0]);
      const parsed = parseCSV(text);
      if (parsed) {
        setCsvContext({ name: csvFiles[0].name, ...parsed });
        const raw = parseCsvToRows(text);
        const { rows, headers } = enrichWithEngagement(raw.rows, raw.headers);
        setSessionCsvHeaders(headers);
        setSessionCsvRows(rows);
        setCsvDataSummary(computeDatasetSummary(rows, headers));
        setSessionSlimCsv(buildSlimCsv(rows, headers));
      }
    }
    if (imageFiles.length > 0) {
      const newImages = await Promise.all(
        imageFiles.map(async (f) => ({
          data: await fileToBase64(f),
          mimeType: f.type,
          name: f.name,
        }))
      );
      setImages((prev) => [...prev, ...newImages]);
    }
  };

  // ── Stop generation ─────────────────────────────────────────────────────────

  const handlePaste = async (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageItems = items.filter((item) => item.type.startsWith('image/'));
    if (!imageItems.length) return;
    e.preventDefault();
    const newImages = await Promise.all(
      imageItems.map(
        (item) =>
          new Promise((resolve) => {
            const file = item.getAsFile();
            if (!file) return resolve(null);
            const reader = new FileReader();
            reader.onload = () =>
              resolve({ data: reader.result.split(',')[1], mimeType: file.type, name: 'pasted-image' });
            reader.readAsDataURL(file);
          })
      )
    );
    setImages((prev) => [...prev, ...newImages.filter(Boolean)]);
  };

  const handleStop = () => {
    abortRef.current = true;
  };

  // ── Tool Detection in Send ─────────────────────────────────────────

  const detectAndHandleTools = (text) => {
    if (!channelData?.videos) return false;

    const lowerText = text.toLowerCase();
    
    // Task 4: Image Generation
    if (lowerText.includes('generate image') || lowerText.includes('create image') || lowerText.includes('draw')) {
      const prompt = text.replace(/generate image|create image|draw/gi, '').trim();
      if (prompt) {
        handleGenerateImage(prompt, lowerText.includes('anchor'));
        return true;
      }
    }
    
    // Task 5: Plot metric
    if (lowerText.includes('plot') || lowerText.includes('chart') || lowerText.includes('graph')) {
      const metrics = ['viewCount', 'likeCount', 'commentCount', 'duration'];
      const metricMap = {
        'view': 'viewCount',
        'views': 'viewCount',
        'like': 'likeCount',
        'likes': 'likeCount',
        'comment': 'commentCount',
        'comments': 'commentCount',
        'duration': 'duration'
      };
      
      for (const [key, value] of Object.entries(metricMap)) {
        if (lowerText.includes(key)) {
          handlePlotMetric(value, channelData.videos);
          return true;
        }
      }
    }
    
    // Task 6: Play video
    if (lowerText.includes('play') || lowerText.includes('open') || lowerText.includes('watch')) {
      handlePlayVideo(text);
      return true;
    }
    
    // Task 7: Statistics
    if (lowerText.includes('stat') || lowerText.includes('average') || lowerText.includes('mean') || 
        lowerText.includes('median') || lowerText.includes('distribution')) {
      const metrics = ['viewCount', 'likeCount', 'commentCount', 'duration'];
      const metricMap = {
        'view': 'viewCount',
        'views': 'viewCount',
        'like': 'likeCount',
        'likes': 'likeCount',
        'comment': 'commentCount',
        'comments': 'commentCount',
        'duration': 'duration'
      };
      
      for (const [key, value] of Object.entries(metricMap)) {
        if (lowerText.includes(key)) {
          handleComputeStats(value, channelData.videos);
          return true;
        }
      }
    }
    
    return false;
  };

  // ── Send message ────────────────────────────────────────────────────────────

  const handleSend = async () => {
    const text = input.trim();
    if ((!text && !images.length && !csvContext) || streaming || !activeSessionId) return;

    // Check if this is a tool request that we can handle directly
    if (detectAndHandleTools(text)) {
      setInput('');
      return;
    }

    // Lazily create the session in DB on the very first message
    let sessionId = activeSessionId;
    if (sessionId === 'new') {
      const title = chatTitle();
      const { id } = await createSession(username, 'lisa', title);
      sessionId = id;
      justCreatedSessionRef.current = true;
      setActiveSessionId(id);
      setSessions((prev) => [{ id, agent: 'lisa', title, createdAt: new Date().toISOString(), messageCount: 0 }, ...prev]);
    }

    // ── Routing intent ────────────────────────────────────────────────
    const PYTHON_ONLY_KEYWORDS = /\b(regression|scatter|histogram|seaborn|matplotlib|numpy|time.?series|heatmap|box.?plot|violin|distribut|linear.?model|logistic|forecast|trend.?line)\b/i;
    const wantPythonOnly = PYTHON_ONLY_KEYWORDS.test(text);
    const wantCode = CODE_KEYWORDS.test(text) && !sessionCsvRows;
    const capturedCsv = csvContext;
    const needsBase64 = !!capturedCsv && wantPythonOnly;
    const useTools = !!sessionCsvRows && !wantPythonOnly && !wantCode && !capturedCsv;
    const useCodeExecution = wantPythonOnly || wantCode;

    // ── Build prompt ─────────────────────────────────────────────────
    const sessionSummary = csvDataSummary || '';
    const slimCsvBlock = sessionSlimCsv
      ? `\n\nFull dataset (key columns):\n\`\`\`csv\n${sessionSlimCsv}\n\`\`\``
      : '';

    const csvPrefix = capturedCsv
      ? needsBase64
        ? `[CSV File: "${capturedCsv.name}" | ${capturedCsv.rowCount} rows | Columns: ${capturedCsv.headers.join(', ')}]

${sessionSummary}${slimCsvBlock}

IMPORTANT — to load the full data in Python use this exact pattern:
\`\`\`python
import pandas as pd, io, base64
df = pd.read_csv(io.BytesIO(base64.b64decode("${capturedCsv.base64}")))
\`\`\`

---`
        : `[CSV File: "${capturedCsv.name}" | ${capturedCsv.rowCount} rows | Columns: ${capturedCsv.headers.join(', ')}]

${sessionSummary}${slimCsvBlock}

---`
      : sessionSummary
      ? `[CSV columns: ${sessionCsvHeaders?.join(', ')}]\n\n${sessionSummary}\n\n---\n\n`
      : '';

    const userContent = text || (images.length ? '(Image)' : '(CSV attached)');
    const promptForGemini = csvPrefix + (text || (images.length ? 'What do you see in this image?' : 'Please analyze this CSV data.'));

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: userContent,
      timestamp: new Date().toISOString(),
      images: [...images],
      csvName: capturedCsv?.name || null,
    };

    setMessages((m) => [...m, userMsg]);
    setInput('');
    const capturedImages = [...images];
    setImages([]);
    setCsvContext(null);
    setStreaming(true);

    await saveMessage(sessionId, 'user', userContent, capturedImages.length ? capturedImages : null);

    const imageParts = capturedImages.map((img) => ({ mimeType: img.mimeType, data: img.data }));

    const history = messages
      .filter((m) => m.role === 'user' || m.role === 'model')
      .map((m) => ({ role: m.role, content: m.content || messageText(m) }));

    const assistantId = `a-${Date.now()}`;
    setMessages((m) => [
      ...m,
      { id: assistantId, role: 'model', content: '', timestamp: new Date().toISOString() },
    ]);

    abortRef.current = false;

    let fullContent = '';
    let groundingData = null;
    let structuredParts = null;
    let toolCharts = [];
    let toolCalls = [];

    try {
      if (useTools) {
        console.log('[Chat] useTools=true | rows:', sessionCsvRows.length, '| headers:', sessionCsvHeaders);
        
        const { text: answer, charts: returnedCharts, toolCalls: returnedCalls } = await chatWithCsvTools(
          history,
          promptForGemini,
          sessionCsvHeaders,
          (toolName, args) => executeTool(toolName, args, sessionCsvRows)
        );
        fullContent = answer;
        toolCharts = returnedCharts || [];
        toolCalls = returnedCalls || [];
        
        setMessages((m) =>
          m.map((msg) =>
            msg.id === assistantId
              ? {
                  ...msg,
                  content: fullContent,
                  charts: toolCharts.length ? toolCharts : undefined,
                  toolCalls: toolCalls.length ? toolCalls : undefined,
                }
              : msg
          )
        );
      } else {
        for await (const chunk of streamChat(history, promptForGemini, imageParts, useCodeExecution)) {
          if (abortRef.current) break;
          if (chunk.type === 'text') {
            fullContent += chunk.text;
            setMessages((m) =>
              m.map((msg) => (msg.id === assistantId ? { ...msg, content: fullContent } : msg))
            );
          } else if (chunk.type === 'fullResponse') {
            structuredParts = chunk.parts;
            setMessages((m) =>
              m.map((msg) =>
                msg.id === assistantId ? { ...msg, content: '', parts: structuredParts } : msg
              )
            );
          } else if (chunk.type === 'grounding') {
            groundingData = chunk.data;
          }
        }
      }
    } catch (err) {
      const errText = `Error: ${err.message}`;
      setMessages((m) =>
        m.map((msg) => (msg.id === assistantId ? { ...msg, content: errText } : msg))
      );
      fullContent = errText;
    }

    if (groundingData) {
      setMessages((m) =>
        m.map((msg) => (msg.id === assistantId ? { ...msg, grounding: groundingData } : msg))
      );
    }

    const savedContent = structuredParts
      ? structuredParts.filter((p) => p.type === 'text').map((p) => p.text).join('\n')
      : fullContent;
    
    await saveMessage(
      sessionId,
      'model',
      savedContent,
      null,
      toolCharts.length ? toolCharts : null,
      toolCalls.length ? toolCalls : null
    );

    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, messageCount: s.messageCount + 2 } : s))
    );

    setStreaming(false);
    inputRef.current?.focus();
  };

  const removeImage = (i) => setImages((prev) => prev.filter((_, idx) => idx !== i));

  const activeSession = sessions.find((s) => s.id === activeSessionId);

  const formatDate = (dateStr) => {
    const d = new Date(dateStr);
    const diffDays = Math.floor((Date.now() - d) / 86400000);
    const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (diffDays === 0) return `Today · ${time}`;
    if (diffDays === 1) return `Yesterday · ${time}`;
    return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${time}`;
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="chat-layout">
      {/* ── Sidebar ──────────────────────────────── */}
      <aside className="chat-sidebar">
        <div className="sidebar-top">
          <h1 className="sidebar-title">Chat</h1>
          <button className="new-chat-btn" onClick={handleNewChat}>
            + New Chat
          </button>
        </div>

        <div className="sidebar-sessions">
          {sessions.map((session) => (
            <div
              key={session.id}
              className={`sidebar-session${session.id === activeSessionId ? ' active' : ''}`}
              onClick={() => handleSelectSession(session.id)}
            >
              <div className="sidebar-session-info">
                <span className="sidebar-session-title">{session.title}</span>
                <span className="sidebar-session-date">{formatDate(session.createdAt)}</span>
              </div>
              <div
                className="sidebar-session-menu"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMenuId(openMenuId === session.id ? null : session.id);
                }}
              >
                <span className="three-dots">⋮</span>
                {openMenuId === session.id && (
                  <div className="session-dropdown">
                    <button
                      className="session-delete-btn"
                      onClick={(e) => handleDeleteSession(session.id, e)}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="sidebar-footer">
          <span className="sidebar-username">{displayName}</span>
          <button onClick={onLogout} className="sidebar-logout">
            Log out
          </button>
        </div>
      </aside>

      {/* ── Main chat area ───────────────────────── */}
      <div className="chat-main">
        <header className="chat-header">
          <h2 className="chat-header-title">{activeSession?.title ?? 'New Chat'}</h2>
        </header>

        <div
          className={`chat-messages${dragOver ? ' drag-over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          {messages.map((m) => (
            <div key={m.id} className={`chat-msg ${m.role}`}>
              <div className="chat-msg-meta">
                <span className="chat-msg-role">
                  {m.role === 'user' ? (user?.firstName || username) : 'Lisa'}
                </span>
                <span className="chat-msg-time">
                  {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>

              {/* CSV badge on user messages */}
              {m.csvName && (
                <div className="msg-csv-badge">
                  📄 {m.csvName}
                </div>
              )}

              {/* Image attachments */}
              {m.images?.length > 0 && (
                <div className="chat-msg-images">
                  {m.images.map((img, i) => (
                    <img key={i} src={`data:${img.mimeType};base64,${img.data}`} alt="" className="chat-msg-thumb" />
                  ))}
                </div>
              )}

              {/* Message body */}
              <div className="chat-msg-content">
                {m.role === 'model' ? (
                  m.parts ? (
                    <StructuredParts parts={m.parts} />
                  ) : m.content ? (
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                  ) : (
                    <span className="thinking-dots">
                      <span /><span /><span />
                    </span>
                  )
                ) : (
                  m.content
                )}
              </div>

              {/* Tool calls log */}
              {m.toolCalls?.length > 0 && (
                <details className="tool-calls-details">
                  <summary className="tool-calls-summary">
                    🔧 {m.toolCalls.length} tool{m.toolCalls.length > 1 ? 's' : ''} used
                  </summary>
                  <div className="tool-calls-list">
                    {m.toolCalls.map((tc, i) => (
                      <div key={i} className="tool-call-item">
                        <span className="tool-call-name">{tc.name}</span>
                        <span className="tool-call-args">{JSON.stringify(tc.args)}</span>
                        {tc.result && !tc.result._chartType && (
                          <span className="tool-call-result">
                            → {JSON.stringify(tc.result).slice(0, 200)}
                            {JSON.stringify(tc.result).length > 200 ? '…' : ''}
                          </span>
                        )}
                        {tc.result?._chartType && (
                          <span className="tool-call-result">→ rendered chart</span>
                        )}
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {/* Task 4: Generated Image Display */}
              {m.generatedImage && (
                <div className="generated-image-wrapper">
                  <GeneratedImage 
                    imageUrl={m.generatedImage.url}
                    prompt={m.generatedImage.prompt}
                  />
                </div>
              )}

              {/* Task 5: Chart Display */}
              {m.chart && (
                <MetricTimeChart 
                  data={m.chart.data}
                  metric={m.chart.metric}
                  title={m.chart.title}
                />
              )}

              {/* Task 6: Video Card Display */}
              {m.video && (
                <VideoCard video={m.video} />
              )}

              {/* Task 7: Statistics Display */}
              {m.stats && (
                <div className="stats-container">
                  <h4>📊 Statistics for {m.stats.metric}</h4>
                  <div className="stats-grid">
                    <div className="stat-card">
                      <span className="stat-label">Mean</span>
                      <span className="stat-value">{formatNumber(m.stats.mean)}</span>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">Median</span>
                      <span className="stat-value">{formatNumber(m.stats.median)}</span>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">Std Dev</span>
                      <span className="stat-value">{formatNumber(m.stats.std)}</span>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">Min</span>
                      <span className="stat-value">{formatNumber(m.stats.min)}</span>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">Max</span>
                      <span className="stat-value">{formatNumber(m.stats.max)}</span>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">Count</span>
                      <span className="stat-value">{m.stats.count}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Engagement charts from tool calls */}
              {m.charts && m.charts.map((chart, ci) => {
                if (chart._chartType === 'engagement') {
                  return (
                    <EngagementChart
                      key={ci}
                      data={chart.data}
                      metricColumn={chart.metricColumn}
                    />
                  );
                }
                return null;
              })}

              {/* Search sources */}
              {m.grounding?.groundingChunks?.length > 0 && (
                <div className="chat-msg-sources">
                  <span className="sources-label">Sources</span>
                  <div className="sources-list">
                    {m.grounding.groundingChunks.map((chunk, i) =>
                      chunk.web ? (
                        <a key={i} href={chunk.web.uri} target="_blank" rel="noreferrer" className="source-link">
                          {chunk.web.title || chunk.web.uri}
                        </a>
                      ) : null
                    )}
                  </div>
                  {m.grounding.webSearchQueries?.length > 0 && (
                    <div className="sources-queries">
                      Searched: {m.grounding.webSearchQueries.join(' · ')}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {dragOver && <div className="chat-drop-overlay">Drop CSV or images here</div>}

        {/* ── Input area ── */}
        <div className="chat-input-area">
          {/* JSON Upload Area */}
          <div className="chat-json-area">
            {!channelData && !showJSONUploader && (
              <button 
                className="attach-json-btn"
                onClick={toggleJSONUploader}
                title="Load YouTube channel data"
              >
                📊 Load Channel Data
              </button>
            )}
            
            {showJSONUploader && (
              <div className="json-uploader-wrapper">
                <JSONUploader onJSONLoaded={handleJSONLoaded} />
                <button 
                  className="cancel-upload-btn"
                  onClick={() => setShowJSONUploader(false)}
                >
                  Cancel
                </button>
              </div>
            )}
            
            {channelData && (
              <JSONChip 
                fileName={channelFileName}
                channelName={channelData.channelName}
                videoCount={channelData.videos.length}
                onClear={handleClearJSONData}
              />
            )}
          </div>
          
          {/* CSV chip */}
          {csvContext && (
            <div className="csv-chip">
              <span className="csv-chip-icon">📄</span>
              <span className="csv-chip-name">{csvContext.name}</span>
              <span className="csv-chip-meta">
                {csvContext.rowCount} rows · {csvContext.headers.length} cols
              </span>
              <button className="csv-chip-remove" onClick={() => setCsvContext(null)} aria-label="Remove CSV">×</button>
            </div>
          )}

          {/* Image previews */}
          {images.length > 0 && (
            <div className="chat-image-previews">
              {images.map((img, i) => (
                <div key={i} className="chat-img-preview">
                  <img src={`data:${img.mimeType};base64,${img.data}`} alt="" />
                  <button type="button" onClick={() => removeImage(i)} aria-label="Remove">×</button>
                </div>
              ))}
            </div>
          )}

          {/* Hidden file picker */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.csv,text/csv"
            multiple
            style={{ display: 'none' }}
            onChange={handleFileSelect}
          />

          <div className="chat-input-row">
            <button
              type="button"
              className="attach-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={streaming}
              title="Attach image or CSV"
            >
              📎
            </button>
            <input
              ref={inputRef}
              type="text"
              placeholder="Ask a question, request analysis, or write & run code…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
              onPaste={handlePaste}
              disabled={streaming}
            />
            {streaming ? (
              <button onClick={handleStop} className="stop-btn">
                ■ Stop
              </button>
            ) : (
              <button
                onClick={handleSend}
                disabled={!input.trim() && !images.length && !csvContext}
              >
                Send
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}