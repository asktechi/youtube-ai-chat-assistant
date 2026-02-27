import React, { useState } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  BarChart,
  Bar
} from 'recharts';
import { formatNumber } from '../utils/stats';
import './MetricTimeChart.css';

const MetricTimeChart = ({ data, metric, title }) => {
  const [enlarged, setEnlarged] = useState(false);
  const [chartType, setChartType] = useState('line');

  // Format data for chart
  const chartData = data.map(item => ({
    ...item,
    date: new Date(item.publishedAt).toLocaleDateString(),
    value: item[metric] || 0
  }));

  const handleDownload = () => {
    // Capture chart as PNG (simplified - in production use html2canvas)
    const chartElement = document.getElementById('metric-chart');
    alert('In production, this would download as PNG. For now, take a screenshot!');
  };

  const Chart = chartType === 'line' ? LineChart : BarChart;
  const DataLine = chartType === 'line' ? Line : Bar;

  return (
    <>
      <div className="chart-container">
        <div className="chart-header">
          <div className="chart-title">
            <h4>{title || `${metric} Over Time`}</h4>
            <span className="chart-metric">{metric}</span>
          </div>
          <div className="chart-controls">
            <select 
              value={chartType} 
              onChange={(e) => setChartType(e.target.value)}
              className="chart-type-select"
            >
              <option value="line">Line Chart</option>
              <option value="bar">Bar Chart</option>
            </select>
            <button onClick={() => setEnlarged(true)} className="chart-btn" title="Enlarge">
              🔍
            </button>
            <button onClick={handleDownload} className="chart-btn" title="Download">
              💾
            </button>
          </div>
        </div>
        
        <div id="metric-chart" className="chart-wrapper">
          <ResponsiveContainer width="100%" height={300}>
            <Chart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" angle={-45} textAnchor="end" height={60} />
              <YAxis tickFormatter={formatNumber} />
              <Tooltip 
                formatter={(value) => formatNumber(value)}
                labelFormatter={(label) => `Date: ${label}`}
              />
              <Legend />
              {chartType === 'line' ? (
                <Line 
                  type="monotone" 
                  dataKey="value" 
                  name={metric}
                  stroke="#00356b" 
                  strokeWidth={2}
                  dot={{ fill: '#ffd700', r: 4 }}
                  activeDot={{ r: 8 }}
                />
              ) : (
                <Bar 
                  dataKey="value" 
                  name={metric}
                  fill="#00356b"
                  fillOpacity={0.8}
                />
              )}
            </Chart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Enlarged Modal */}
      {enlarged && (
        <div className="chart-modal" onClick={() => setEnlarged(false)}>
          <div className="chart-modal-content" onClick={e => e.stopPropagation()}>
            <div className="chart-modal-header">
              <h3>{title || `${metric} Over Time`}</h3>
              <button className="modal-close" onClick={() => setEnlarged(false)}>×</button>
            </div>
            <div className="chart-modal-body">
              <ResponsiveContainer width="100%" height={500}>
                <Chart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" angle={-45} textAnchor="end" height={60} />
                  <YAxis tickFormatter={formatNumber} />
                  <Tooltip 
                    formatter={(value) => formatNumber(value)}
                    labelFormatter={(label) => `Date: ${label}`}
                  />
                  <Legend />
                  {chartType === 'line' ? (
                    <Line 
                      type="monotone" 
                      dataKey="value" 
                      name={metric}
                      stroke="#00356b" 
                      strokeWidth={3}
                      dot={{ fill: '#ffd700', r: 6 }}
                      activeDot={{ r: 10 }}
                    />
                  ) : (
                    <Bar 
                      dataKey="value" 
                      name={metric}
                      fill="#00356b"
                      fillOpacity={0.8}
                    />
                  )}
                </Chart>
              </ResponsiveContainer>
            </div>
            <div className="chart-modal-footer">
              <button onClick={handleDownload} className="download-btn">
                Download as PNG
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default MetricTimeChart;