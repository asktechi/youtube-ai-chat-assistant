const express = require('express');
const router = express.Router();
const axios = require('axios');

// YouTube API configuration
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY || 'AIzaSyC77T9-DY-NRCGZtsEu4uFHpr6jRPAbo8U'; // You can use your Gemini key or get a YouTube API key
const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

// Helper to extract channel ID from various URL formats
const extractChannelInfo = (url) => {
  // Handle @username format
  if (url.includes('/@')) {
    const username = url.split('/@')[1].split('/')[0];
    return { type: 'handle', value: username };
  }
  // Handle /channel/ID format
  if (url.includes('/channel/')) {
    const channelId = url.split('/channel/')[1].split('/')[0];
    return { type: 'id', value: channelId };
  }
  // Handle youtube.com/c/ or /user/ formats
  if (url.includes('/c/') || url.includes('/user/')) {
    const custom = url.split('/c/')[1]?.split('/')[0] || url.split('/user/')[1]?.split('/')[0];
    return { type: 'forUsername', value: custom };
  }
  // If just the handle or ID is provided
  if (url.startsWith('@')) {
    return { type: 'handle', value: url.substring(1) };
  }
  if (url.length === 24 && url.startsWith('UC')) {
    return { type: 'id', value: url };
  }
  throw new Error('Invalid YouTube channel URL format');
};

// Get channel details
const getChannelDetails = async (channelInfo) => {
  let params = {
    key: YOUTUBE_API_KEY,
    part: 'snippet,contentDetails,statistics'
  };

  if (channelInfo.type === 'id') {
    params.id = channelInfo.value;
  } else if (channelInfo.type === 'handle') {
    params.forHandle = channelInfo.value;
  } else if (channelInfo.type === 'forUsername') {
    params.forUsername = channelInfo.value;
  }

  const response = await axios.get(`${YOUTUBE_API_BASE}/channels`, { params });
  
  if (!response.data.items || response.data.items.length === 0) {
    throw new Error('Channel not found');
  }

  return response.data.items[0];
};

// Get videos from channel
const getChannelVideos = async (playlistId, maxResults) => {
  const videos = [];
  let nextPageToken = null;

  while (videos.length < maxResults) {
    const params = {
      key: YOUTUBE_API_KEY,
      part: 'snippet,contentDetails',
      playlistId: playlistId,
      maxResults: Math.min(50, maxResults - videos.length),
      pageToken: nextPageToken
    };

    const response = await axios.get(`${YOUTUBE_API_BASE}/playlistItems`, { params });
    
    const videoIds = response.data.items.map(item => item.snippet.resourceId.videoId);
    
    // Get detailed statistics for videos
    const statsResponse = await axios.get(`${YOUTUBE_API_BASE}/videos`, {
      params: {
        key: YOUTUBE_API_KEY,
        part: 'statistics',
        id: videoIds.join(',')
      }
    });

    const statsMap = {};
    statsResponse.data.items.forEach(item => {
      statsMap[item.id] = item.statistics;
    });

    response.data.items.forEach(item => {
      const videoId = item.snippet.resourceId.videoId;
      const stats = statsMap[videoId] || {};
      
      videos.push({
        title: item.snippet.title,
        description: item.snippet.description,
        publishedAt: item.snippet.publishedAt,
        videoId: videoId,
        url: `https://youtube.com/watch?v=${videoId}`,
        thumbnail: item.snippet.thumbnails.high?.url || item.snippet.thumbnails.default?.url,
        viewCount: parseInt(stats.viewCount) || 0,
        likeCount: parseInt(stats.likeCount) || 0,
        commentCount: parseInt(stats.commentCount) || 0,
        duration: item.contentDetails.duration
      });
    });

    nextPageToken = response.data.nextPageToken;
    if (!nextPageToken) break;
  }

  return videos.slice(0, maxResults);
};

// Download endpoint
router.post('/download', async (req, res) => {
  try {
    const { url, maxVideos } = req.body;
    
    if (!url) {
      return res.status(400).json({ error: 'URL is required' });
    }

    const maxVideosNum = Math.min(parseInt(maxVideos) || 10, 50);
    
    console.log(`Processing YouTube URL: ${url}, max: ${maxVideosNum}`);
    
    // Extract channel info
    const channelInfo = extractChannelInfo(url);
    console.log('Channel info:', channelInfo);
    
    // Get channel details
    const channel = await getChannelDetails(channelInfo);
    const uploadsPlaylistId = channel.contentDetails.relatedPlaylists.uploads;
    
    // Get videos
    const videos = await getChannelVideos(uploadsPlaylistId, maxVideosNum);
    
    const result = {
      channelName: channel.snippet.title,
      channelId: channel.id,
      channelDescription: channel.snippet.description,
      subscriberCount: parseInt(channel.statistics.subscriberCount) || 0,
      videoCount: parseInt(channel.statistics.videoCount) || 0,
      viewCount: parseInt(channel.statistics.viewCount) || 0,
      publishedAt: channel.snippet.publishedAt,
      thumbnails: channel.snippet.thumbnails,
      videos: videos
    };
    
    res.json(result);
  } catch (error) {
    console.error('YouTube API error:', error.response?.data || error.message);
    res.status(500).json({ 
      error: error.response?.data?.error?.message || error.message 
    });
  }
});

module.exports = router;