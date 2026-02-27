import { useState } from 'react';
import Auth from './components/Auth';
import Chat from './components/Chat';
import YouTubeDownload from './pages/YouTubeDownload';
import './App.css';

function App() {
  const [user, setUser] = useState(() => {
    const savedUser = localStorage.getItem('chatapp_user');
    try {
      return savedUser ? JSON.parse(savedUser) : null;
    } catch {
      return savedUser ? { username: savedUser } : null;
    }
  });
  const [currentPage, setCurrentPage] = useState('chat');

  const handleLogin = (userData) => {
    localStorage.setItem('chatapp_user', JSON.stringify(userData));
    setUser(userData);
  };

  const handleLogout = () => {
    localStorage.removeItem('chatapp_user');
    setUser(null);
  };

  if (!user) {
    return <Auth onLogin={handleLogin} />;
  }

  return (
    <div className="app">
      <nav className="app-nav">
        <div className="nav-brand">
          <span>🎓</span>
          <h2>Yale Social AI</h2>
        </div>
        
        <button 
          className={`nav-btn ${currentPage === 'chat' ? 'active' : ''}`}
          onClick={() => setCurrentPage('chat')}
        >
          <span>💬</span> Chat with Lisa
        </button>
        
        <button 
          className={`nav-btn ${currentPage === 'youtube' ? 'active' : ''}`}
          onClick={() => setCurrentPage('youtube')}
        >
          <span>📺</span> YouTube Download
        </button>
        
        <div className="nav-user">
          <div className="user-info">
            <div className="user-avatar">
              {user.firstName ? user.firstName.charAt(0) : user.username.charAt(0)}
            </div>
            <span className="user-name">
              {user.firstName ? `${user.firstName} ${user.lastName || ''}` : user.username}
            </span>
          </div>
          <button onClick={handleLogout} className="logout-btn">
            <span>🚪</span> Logout
          </button>
        </div>
      </nav>

      <main className="app-main">
        {currentPage === 'chat' ? (
          <Chat user={user} onLogout={handleLogout} />
        ) : (
          <YouTubeDownload />
        )}
      </main>
    </div>
  );
}

export default App;