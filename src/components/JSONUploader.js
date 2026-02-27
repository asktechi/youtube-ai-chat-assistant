import React, { useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import './JSONUploader.css';

const JSONUploader = ({ onJSONLoaded }) => {
  const onDrop = useCallback((acceptedFiles) => {
    const file = acceptedFiles[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const jsonData = JSON.parse(e.target.result);
        onJSONLoaded(jsonData, file.name);
      } catch (error) {
        alert('Invalid JSON file. Please upload a valid YouTube channel data JSON.');
      }
    };
    reader.readAsText(file);
  }, [onJSONLoaded]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/json': ['.json']
    },
    maxFiles: 1
  });

  return (
    <div 
      {...getRootProps()} 
      className={`json-uploader ${isDragActive ? 'drag-active' : ''}`}
    >
      <input {...getInputProps()} />
      <div className="uploader-content">
        <span className="upload-icon">📄</span>
        {isDragActive ? (
          <p>Drop the JSON file here...</p>
        ) : (
          <>
            <p className="upload-title">Drag & drop YouTube channel JSON</p>
            <p className="upload-subtitle">or click to select file</p>
            <p className="upload-hint">Upload the JSON from the YouTube Download tab</p>
          </>
        )}
      </div>
    </div>
  );
};

export default JSONUploader;