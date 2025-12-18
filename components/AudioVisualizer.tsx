
import React from 'react';

interface AudioVisualizerProps {
  isActive: boolean;
  color: string;
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({ isActive, color }) => {
  return (
    <div className="flex items-center justify-center gap-1 h-6">
      {[...Array(5)].map((_, i) => (
        <div
          key={i}
          className={`w-1 rounded-full bg-${color}-500 transition-all duration-300`}
          style={{
            height: isActive ? `${Math.random() * 100 + 20}%` : '4px',
            animation: isActive ? `pulse 0.8s ease-in-out infinite ${i * 0.1}s` : 'none'
          }}
        />
      ))}
      <style>{`
        @keyframes pulse {
          0%, 100% { height: 20%; }
          50% { height: 100%; }
        }
      `}</style>
    </div>
  );
};
