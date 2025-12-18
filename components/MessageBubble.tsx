
import React from 'react';
import { Message } from '../types';
import { Badge } from './Layout';

interface MessageBubbleProps {
  message: Message;
  isAI: boolean;
  color: string;
  onPlaySuggested?: (text: string) => void;
  onPlayMessage?: (text: string) => void;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({ message, isAI, color, onPlaySuggested, onPlayMessage }) => {
  if (isAI && message.isLoadingAudio) {
    return (
      <div className="flex w-full mb-6 justify-start animate-pulse">
        <div className="max-w-[85%] flex flex-col items-start">
          <div className="bg-white border border-gray-100 px-4 py-3 rounded-2xl rounded-tl-none flex items-center gap-3">
             <div className="flex gap-1">
               <div className="w-1.5 h-1.5 bg-gray-300 rounded-full animate-bounce"></div>
               <div className="w-1.5 h-1.5 bg-gray-300 rounded-full animate-bounce delay-75"></div>
               <div className="w-1.5 h-1.5 bg-gray-300 rounded-full animate-bounce delay-150"></div>
             </div>
             <span className="text-xs text-gray-400 font-medium">准备语音中...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex w-full mb-6 ${isAI ? 'justify-start' : 'justify-end'}`}>
      <div className={`max-w-[85%] flex flex-col ${isAI ? 'items-start' : 'items-end'}`}>
        <div 
          className={`relative group px-4 py-3 rounded-2xl text-sm leading-relaxed shadow-sm transition-all
            ${isAI 
              ? 'bg-white border border-gray-100 text-gray-800 rounded-tl-none' 
              : `bg-${color}-600 text-white rounded-tr-none`}`}
        >
          {message.text}
          {isAI && (
            <button 
              onClick={() => onPlayMessage?.(message.text)}
              className="absolute -right-8 top-1/2 -translate-y-1/2 text-gray-400 hover:text-blue-500 opacity-0 group-hover:opacity-100 transition-opacity p-2"
              title="重新播放"
            >
              <i className="fas fa-volume-up"></i>
            </button>
          )}
        </div>

        {message.correction?.has_error && (
          <div className="mt-2 w-full max-w-sm bg-red-50 border border-red-100 rounded-xl p-3 shadow-sm animate-in fade-in slide-in-from-top-2 duration-300">
            <div className="flex items-center gap-2 mb-1">
              <i className="fas fa-magic text-red-500 text-xs"></i>
              <span className="text-[10px] font-bold uppercase tracking-wider text-red-600">语法纠错</span>
            </div>
            <p className="text-xs text-red-800 font-medium mb-1 italic">
              "{message.correction.original_text}"
            </p>
            <p className="text-xs text-green-700 font-bold mb-1">
              → {message.correction.corrected_text}
            </p>
            <p className="text-[10px] text-gray-600 leading-tight">
              {message.correction.explanation}
            </p>
          </div>
        )}

        {isAI && message.suggested && (
          <div className="mt-2 flex items-center gap-2 px-3 py-1.5 bg-gray-100 rounded-full text-[10px] text-gray-500 font-medium group">
            <span className="opacity-60">建议：</span> 
            <span className="text-gray-700 select-all">"{message.suggested}"</span>
            <button 
              onClick={() => onPlaySuggested?.(message.suggested!)}
              className="ml-1 text-blue-500 hover:text-blue-700 transition-colors p-1"
              title="朗读建议"
            >
              <i className="fas fa-headphones text-[12px]"></i>
            </button>
          </div>
        )}
        
        <span className="mt-1 text-[10px] text-gray-400 font-medium uppercase tracking-tighter">
          {new Date(message.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>
    </div>
  );
};
