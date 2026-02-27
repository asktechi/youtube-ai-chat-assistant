import React from 'react';
import './JSONChip.css';

const JSONChip = ({ fileName, channelName, videoCount, onClear }) => {
  return (
    <div className="json-chip">
      <div className="chip-icon">📊</div>
      <div className="chip-info">
        <div className="chip-filename">{fileName}</div>
        <div className="chip-details">
          {channelName} • {videoCount} videos
        </div>
      </div>
      <button className="chip-clear" onClick={onClear} title="Remove data">
        ×
      </button>
    </div>
  );
};

export default JSONChip;