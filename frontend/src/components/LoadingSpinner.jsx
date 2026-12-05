const LoadingSpinner = () => {
  return (
    <div className="loading-container">
      <div className="loading-content">
        {/* Phone outline animation */}
        <div className="phone-loader">
          <div className="phone-body">
            <div className="phone-screen">
              <div className="phone-notch"></div>
              <div className="loading-bars">
                <div className="bar bar-1"></div>
                <div className="bar bar-2"></div>
                <div className="bar bar-3"></div>
                <div className="bar bar-4"></div>
              </div>
            </div>
            <div className="phone-button"></div>
          </div>
        </div>
        
        {/* Loading text */}
        <div className="loading-text">
          <span className="letter">P</span>
          <span className="letter">h</span>
          <span className="letter">o</span>
          <span className="letter">n</span>
          <span className="letter">e</span>
          <span className="letter">i</span>
          <span className="letter">f</span>
          <span className="letter">y</span>
        </div>
        
        {/* Orbiting dots */}
        <div className="orbit-container">
          <div className="orbit-dot orbit-dot-1"></div>
          <div className="orbit-dot orbit-dot-2"></div>
          <div className="orbit-dot orbit-dot-3"></div>
        </div>
      </div>
    </div>
  );
};

export default LoadingSpinner;
