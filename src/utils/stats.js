/**
 * Calculate statistical measures for a numeric array
 */
export const calculateStats = (values) => {
    if (!values || values.length === 0) {
      return { mean: 0, median: 0, std: 0, min: 0, max: 0 };
    }
  
    // Sort values for median calculation
    const sorted = [...values].sort((a, b) => a - b);
    
    // Mean
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    
    // Median
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0 
      ? (sorted[mid - 1] + sorted[mid]) / 2 
      : sorted[mid];
    
    // Standard deviation
    const squareDiffs = values.map(value => Math.pow(value - mean, 2));
    const avgSquareDiff = squareDiffs.reduce((a, b) => a + b, 0) / values.length;
    const std = Math.sqrt(avgSquareDiff);
    
    // Min and Max
    const min = Math.min(...values);
    const max = Math.max(...values);
    
    return { mean, median, std, min, max };
  };
  
  /**
   * Format large numbers for display
   */
  export const formatNumber = (num) => {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
  };
  
  /**
   * Parse duration from ISO 8601 format (PT#H#M#S)
   */
  export const parseDuration = (duration) => {
    const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    if (!match) return 0;
    
    const hours = parseInt(match[1]) || 0;
    const minutes = parseInt(match[2]) || 0;
    const seconds = parseInt(match[3]) || 0;
    
    return hours * 3600 + minutes * 60 + seconds;
  };
  
  /**
   * Format duration in seconds to readable string
   */
  export const formatDuration = (seconds) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    
    if (hours > 0) return `${hours}h ${minutes}m`;
    if (minutes > 0) return `${minutes}m ${secs}s`;
    return `${secs}s`;
  };