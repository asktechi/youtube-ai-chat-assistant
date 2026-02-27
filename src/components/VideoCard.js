import React, { useState } from 'react';
import { formatNumber, formatDuration, parseDuration } from '../utils/stats';
import './VideoCard.css';

const VideoCard = ({ video, onClick }) => {
  const [imageError, setImageError] = useState(false);

  const handlePlay = () => {
    window.open(video.url, '_blank');
  };

  const fallbackImage = 'https://via.placeholder.com/320x180?text=No+Thumbnail';

  return (
    <div className="video-card" onClick={onClick || handlePlay}>
      <div className="video-thumbnail">
        <img 
          src={imageError ? fallbackImage : video.thumbnail} 
          alt={video.title}
          onError={() => setImageError(true)}
        />
        <span className="video-duration">
          {formatDuration(parseDuration(video.duration))}
        </span>
      </div>
      
      <div className="video-info">
        <h4 className="video-title">{video.title}</h4>
        
        <div className="video-meta">
          <span className="video-date">
            {new Date(video.publishedAt).toLocaleDateString()}
          </span>
          
          <div className="video-stats">
            <span className="stat" title="Views">
              👁️ {formatNumber(video.viewCount)}
            </span>
            <span className="stat" title="Likes">
              👍 {formatNumber(video.likeCount)}
            </span>
            <span className="stat" title="Comments">
              💬 {formatNumber(video.commentCount)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VideoCard;