import React, { useState } from 'react';
import './GeneratedImage.css';

const GeneratedImage = ({ imageUrl, prompt, onDownload }) => {
  const [enlarged, setEnlarged] = useState(false);

  const handleDownload = () => {
    // Create a download link
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = `generated-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <>
      <div className="generated-image-container">
        <div className="image-header">
          <span className="image-prompt">"{prompt}"</span>
          <div className="image-actions">
            <button onClick={handleDownload} className="image-btn" title="Download">
              💾
            </button>
            <button onClick={() => setEnlarged(true)} className="image-btn" title="Enlarge">
              🔍
            </button>
          </div>
        </div>
        <div className="image-wrapper" onClick={() => setEnlarged(true)}>
          <img src={imageUrl} alt={prompt} className="generated-image" />
        </div>
      </div>

      {enlarged && (
        <div className="image-modal" onClick={() => setEnlarged(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <img src={imageUrl} alt={prompt} className="modal-image" />
            <div className="modal-footer">
              <span className="modal-prompt">{prompt}</span>
              <button onClick={handleDownload} className="modal-download-btn">
                Download Image
              </button>
            </div>
            <button className="modal-close" onClick={() => setEnlarged(false)}>×</button>
          </div>
        </div>
      )}
    </>
  );
};

export default GeneratedImage;