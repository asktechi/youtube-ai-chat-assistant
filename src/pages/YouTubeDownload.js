import React, { useState } from 'react';
import './YouTubeDownload.css';

const YouTubeDownload = () => {
  const [url, setUrl] = useState('');
  const [maxVideos, setMaxVideos] = useState(10);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [jsonData, setJsonData] = useState(null);
  const [error, setError] = useState('');

  const handleDownload = async () => {
    setLoading(true);
    setProgress(0);
    setError('');
    
    // Simulate progress (since YouTube API takes time)
    const progressInterval = setInterval(() => {
      setProgress(prev => Math.min(prev + 5, 90));
    }, 500);

    try {
      // This will call our backend API (we'll create next)
      const response = await fetch('/api/youtube/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          url: url.trim(), 
          maxVideos: parseInt(maxVideos) 
        })
      });

      clearInterval(progressInterval);
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Download failed');
      }

      const data = await response.json();
      setJsonData(data);
      setProgress(100);
    } catch (err) {
      setError(err.message);
      setProgress(0);
    } finally {
      setLoading(false);
      clearInterval(progressInterval);
    }
  };

  const downloadJSON = () => {
    const blob = new Blob([JSON.stringify(jsonData, null, 2)], { type: 'application/json' });
    const downloadUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `${jsonData.channelName.replace(/[^a-z0-9]/gi, '_')}_data.json`;
    a.click();
    URL.revokeObjectURL(downloadUrl);
  };

  return (
    <div className="youtube-download-container">
      <h1>YouTube Channel Download</h1>
      <p className="subtitle">Download video metadata from any YouTube channel</p>
      
      <div className="input-group">
        <label>Channel URL:</label>
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://www.youtube.com/@veritasium"
          disabled={loading}
        />
        <small>Examples: @veritasium, /channel/UC... or full URL</small>
      </div>

      <div className="input-group">
        <label>Max Videos (1-50):</label>
        <input
          type="number"
          min="1"
          max="50"
          value={maxVideos}
          onChange={(e) => setMaxVideos(e.target.value)}
          disabled={loading}
        />
      </div>

      <button 
        onClick={handleDownload} 
        disabled={loading || !url.trim()}
        className="download-btn"
      >
        {loading ? 'Downloading...' : 'Download Channel Data'}
      </button>

      {loading && (
        <div className="progress-container">
          <div className="progress-bar">
            <div className="progress-fill" style={{ width: `${progress}%` }}></div>
          </div>
          <span className="progress-text">{progress}%</span>
        </div>
      )}

      {error && (
        <div className="error-message">
          ❌ {error}
        </div>
      )}

      {jsonData && (
        <div className="result-container">
          <h3>✅ Download Complete!</h3>
          <div className="channel-info">
            <p><strong>Channel:</strong> {jsonData.channelName}</p>
            <p><strong>Videos:</strong> {jsonData.videos.length}</p>
            <p><strong>Subscribers:</strong> {jsonData.subscriberCount?.toLocaleString()}</p>
          </div>
          
          <div className="preview">
            <h4>Preview:</h4>
            <table>
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Views</th>
                  <th>Likes</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {jsonData.videos.slice(0, 5).map((video, i) => (
                  <tr key={i}>
                    <td>{video.title.substring(0, 40)}...</td>
                    <td>{video.viewCount?.toLocaleString()}</td>
                    <td>{video.likeCount?.toLocaleString()}</td>
                    <td>{new Date(video.publishedAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button onClick={downloadJSON} className="save-btn">
            💾 Save JSON File
          </button>
        </div>
      )}
    </div>
  );
};

export default YouTubeDownload;