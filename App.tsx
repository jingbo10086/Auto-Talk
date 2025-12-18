
import React, { useState, useRef, useEffect } from 'react';
import { PersonaType, Message, AIResponse, SpeechSpeed } from './types';
import { PERSONAS } from './constants';
import { processLanguagePartnerResponse, generateSpeech, decodeAudioPCM, translateText } from './services/geminiService';
import { Card, Badge } from './components/Layout';
import { MessageBubble } from './components/MessageBubble';
import { AudioVisualizer } from './components/AudioVisualizer';

declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

const App: React.FC = () => {
  const [selectedPersonaId, setSelectedPersonaId] = useState<PersonaType>(PersonaType.BARISTA);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: "你好！我准备好和你练习了。你想聊点什么？",
      timestamp: Date.now(),
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [interimText, setInterimText] = useState(''); // 新增：中间识别结果
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speechSpeed, setSpeechSpeed] = useState<SpeechSpeed>(1.0);

  // 划词翻译相关状态
  const [selection, setSelection] = useState<{ text: string; x: number; y: number } | null>(null);
  const [translation, setTranslation] = useState<string | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);

  // 单词练习模块状态
  const [practiceWord, setPracticeWord] = useState('');
  const [isPracticeLoading, setIsPracticeLoading] = useState(false);

  // 音频录制相关（用于发送给 Gemini 进行高精度识别）
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const [audioBase64, setAudioBase64] = useState<string | null>(null);

  const persona = PERSONAS[selectedPersonaId];
  const scrollRef = useRef<HTMLDivElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isProcessing, interimText]);

  useEffect(() => {
    const handleMouseUp = () => {
      const selectedText = window.getSelection()?.toString().trim();
      if (selectedText && selectedText.length > 0 && selectedText.length < 200) {
        const range = window.getSelection()?.getRangeAt(0);
        const rect = range?.getBoundingClientRect();
        if (rect) {
          setSelection({
            text: selectedText,
            x: rect.left + rect.width / 2,
            y: rect.top + window.scrollY
          });
          setTranslation(null);
        }
      } else {
        setSelection(null);
      }
    };

    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('touchend', handleMouseUp);
    return () => {
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('touchend', handleMouseUp);
    };
  }, []);

  const handleTranslateSelection = async () => {
    if (!selection) return;
    setIsTranslating(true);
    try {
      const result = await translateText(selection.text);
      setTranslation(result);
    } catch (err) {
      console.error(err);
      setTranslation("翻译失败");
    } finally {
      setIsTranslating(false);
    }
  };

  const handlePlaySelection = async () => {
    if (!selection) return;
    await playAISpeech(selection.text);
  };

  // 初始化语音识别引擎
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US'; 

      recognition.onresult = (event: any) => {
        let currentInterim = '';
        let currentFinal = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            currentFinal += transcript;
          } else {
            currentInterim += transcript;
          }
        }
        
        if (currentFinal) {
          setInputText(prev => {
            const trimmed = prev.trim();
            return trimmed ? `${trimmed} ${currentFinal.trim()}` : currentFinal.trim();
          });
        }
        setInterimText(currentInterim);
      };

      recognition.onstart = () => {
        setIsListening(true);
        setError(null);
        setAudioBase64(null);
        audioChunksRef.current = [];
      };
      
      recognition.onend = () => {
        // 如果我们还处于“听”的状态但识别器结束了（通常是静音超时），尝试重启它
        if (isListening && !isProcessing) {
          try { recognition.start(); } catch(e) {}
        } else {
          setIsListening(false);
          setInterimText('');
        }
      };

      recognition.onerror = (event: any) => {
        if (event.error !== 'no-speech') {
          console.error('Speech recognition error', event.error);
          setIsListening(false);
        }
      };
      recognitionRef.current = recognition;
    }
  }, [isListening, isProcessing]);

  const startMediaRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = () => {
          const base64data = (reader.result as string).split(',')[1];
          setAudioBase64(base64data);
        };
        stream.getTracks().forEach(t => t.stop());
      };

      recorder.start();
    } catch (err) {
      console.error("Failed to start media recording", err);
    }
  };

  const toggleListening = async () => {
    if (!recognitionRef.current) {
      setError("您的浏览器不支持语音识别功能。");
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
      if (mediaRecorderRef.current) mediaRecorderRef.current.stop();
    } else {
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
        recognitionRef.current.start();
        await startMediaRecording();
      } else {
        setError("无法访问麦克风。");
      }
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const finalInput = inputText.trim() || interimText.trim();
    if (!finalInput && !audioBase64 && !isListening) return;
    if (isProcessing) return;

    // 如果正在录音，先停止
    if (isListening) {
      recognitionRef.current.stop();
      if (mediaRecorderRef.current) mediaRecorderRef.current.stop();
      // 等待一小会儿让录音 Blob 转换完成（简单处理，实际可使用 Promise）
      setTimeout(() => proceedWithSend(finalInput), 200);
      return;
    }

    proceedWithSend(finalInput);
  };

  const proceedWithSend = async (textToSend: string) => {
    const userText = textToSend || "Speech Input";
    setInputText('');
    setInterimText('');
    setError(null);

    const userMsg: Message = {
      id: Math.random().toString(36),
      role: 'user',
      text: userText,
      timestamp: Date.now()
    };

    setMessages(prev => [...prev, userMsg]);
    setIsProcessing(true);

    try {
      // 准备语音部分
      const audioPart = audioBase64 ? { data: audioBase64, mimeType: 'audio/webm' } : undefined;

      const aiResponse: AIResponse = await processLanguagePartnerResponse(
        userText,
        persona,
        messages.map(m => ({ role: m.role, text: m.text })),
        audioPart
      );

      setMessages(prev => prev.map(m => m.id === userMsg.id ? { ...m, correction: aiResponse.correction_data } : m));

      const tempId = Math.random().toString(36);
      const loadingMsg: Message = {
        id: tempId,
        role: 'assistant',
        text: aiResponse.spoken_response,
        suggested: aiResponse.suggested_reply,
        timestamp: Date.now(),
        isLoadingAudio: true
      };
      setMessages(prev => [...prev, loadingMsg]);

      await playAISpeech(aiResponse.spoken_response);
      setMessages(prev => prev.map(m => m.id === tempId ? { ...m, isLoadingAudio: false } : m));
      setAudioBase64(null);

    } catch (err: any) {
      setError("处理失败，请重试或检查 API Key。");
    } finally {
      setIsProcessing(false);
    }
  };

  const playAISpeech = async (text: string) => {
    try {
      setIsSpeaking(true);
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      
      const audioBytes = await generateSpeech(text, persona.voice);
      const audioBuffer = await decodeAudioPCM(audioBytes, audioContextRef.current);
      
      const source = audioContextRef.current.createBufferSource();
      source.buffer = audioBuffer;
      source.playbackRate.value = speechSpeed;
      source.connect(audioContextRef.current.destination);
      source.onended = () => setIsSpeaking(false);
      source.start(0);
    } catch (err) {
      console.error("语音播放失败", err);
      setIsSpeaking(false);
    }
  };

  const handlePracticeWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!practiceWord.trim() || isPracticeLoading) return;
    setIsPracticeLoading(true);
    try {
      await playAISpeech(practiceWord.trim());
    } finally {
      setIsPracticeLoading(false);
    }
  };

  const handlePersonaChange = (id: PersonaType) => {
    setSelectedPersonaId(id);
    setMessages([{
      id: 'switch-' + Date.now(),
      role: 'assistant',
      text: `你好！我是${PERSONAS[id].name}，很高兴和你交流。你想说点什么？`,
      timestamp: Date.now()
    }]);
  };

  return (
    <div className="flex flex-col md:flex-row h-screen w-full bg-gray-50 overflow-hidden relative">
      
      {/* 浮动翻译工具栏 */}
      {selection && (
        <div 
          className="fixed z-50 bg-white shadow-2xl rounded-xl border border-gray-100 p-2 min-w-[140px] max-w-xs animate-in fade-in zoom-in duration-200"
          style={{ 
            left: `${Math.min(window.innerWidth - 180, Math.max(20, selection.x - 70))}px`, 
            top: `${selection.y - 70}px` 
          }}
        >
          {translation ? (
            <div className="p-3">
              <div className="flex justify-between items-center mb-2 border-b border-gray-50 pb-1">
                <span className="text-[10px] font-bold text-blue-600 uppercase tracking-widest">AI 翻译结果</span>
                <button onClick={() => setSelection(null)} className="text-gray-300 hover:text-gray-500"><i className="fas fa-times text-xs"></i></button>
              </div>
              <p className="text-xs text-gray-800 leading-relaxed font-medium">{translation}</p>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <button 
                onClick={handleTranslateSelection}
                className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 transition-colors flex items-center justify-center gap-2"
              >
                {isTranslating ? <i className="fas fa-spinner animate-spin"></i> : <i className="fas fa-language text-sm"></i>}
                立即翻译
              </button>
              <button 
                onClick={handlePlaySelection}
                className="w-full px-4 py-2 bg-gray-50 text-gray-700 rounded-lg text-xs font-bold hover:bg-gray-100 transition-colors flex items-center justify-center gap-2"
              >
                <i className="fas fa-volume-up text-sm"></i>
                播放发音
              </button>
            </div>
          )}
          <div className="absolute left-1/2 -bottom-2 -translate-x-1/2 w-4 h-4 bg-white border-b border-r border-gray-100 rotate-45"></div>
        </div>
      )}

      {/* Sidebar */}
      <aside className="w-full md:w-80 bg-white border-r border-gray-100 flex flex-col p-6 overflow-y-auto">
        <div className="flex items-center gap-3 mb-8">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-blue-200">
            <i className="fas fa-bolt text-lg"></i>
          </div>
          <div>
            <h1 className="font-bold text-lg text-gray-900 tracking-tight">Auto-Talk</h1>
            <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">口语大师</p>
          </div>
        </div>

        <h2 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-4">场景切换</h2>
        <div className="space-y-2 mb-8">
          {(Object.values(PERSONAS) as any[]).map((p) => (
            <button
              key={p.id}
              onClick={() => handlePersonaChange(p.id)}
              className={`w-full p-3 rounded-xl border transition-all flex items-center gap-3 text-left
                ${selectedPersonaId === p.id 
                  ? `border-${p.color}-400 bg-${p.color}-50` 
                  : 'border-gray-50 bg-white hover:bg-gray-50'}`}
            >
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 
                ${selectedPersonaId === p.id ? `bg-${p.color}-500 text-white` : 'bg-gray-100 text-gray-400'}`}>
                <i className={`fas ${p.icon} text-sm`}></i>
              </div>
              <div className="overflow-hidden">
                <h3 className={`font-bold text-xs truncate ${selectedPersonaId === p.id ? `text-${p.color}-900` : 'text-gray-700'}`}>
                  {p.name}
                </h3>
              </div>
            </button>
          ))}
        </div>

        <h2 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-4">发音练习</h2>
        <Card className="p-4 bg-gray-50 border-none">
          <form onSubmit={handlePracticeWord} className="flex gap-2">
            <input 
              type="text" 
              value={practiceWord}
              onChange={(e) => setPracticeWord(e.target.value)}
              placeholder="输入单词练习..."
              className="flex-1 bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <button 
              type="submit"
              disabled={isPracticeLoading || !practiceWord.trim()}
              className="w-10 h-10 bg-white border border-gray-200 rounded-lg flex items-center justify-center text-gray-600 hover:text-blue-500 transition-colors"
            >
              {isPracticeLoading ? <i className="fas fa-spinner animate-spin"></i> : <i className="fas fa-play"></i>}
            </button>
          </form>
          <p className="text-[10px] text-gray-400 mt-2">提示：由 Gemini AI 提供最准确的发音。</p>
        </Card>

        <div className="mt-auto pt-8">
          <h2 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">AI 语速设置</h2>
          <div className="flex bg-gray-100 p-1 rounded-xl">
            {([0.75, 1.0, 1.25] as SpeechSpeed[]).map((speed) => (
              <button
                key={speed}
                onClick={() => setSpeechSpeed(speed)}
                className={`flex-1 py-2 text-[10px] font-bold rounded-lg transition-all
                  ${speechSpeed === speed ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
              >
                {speed === 0.75 ? '较慢' : speed === 1.0 ? '正常' : '较快'}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Main Area */}
      <main className="flex-1 flex flex-col h-full bg-gray-50/50 relative">
        
        <header className="h-16 px-6 bg-white/80 backdrop-blur-md border-b border-gray-100 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <Badge color={persona.color}>{persona.name}</Badge>
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${isProcessing || isSpeaking || isListening ? 'bg-green-500' : 'bg-gray-300'}`}></div>
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
                {isProcessing ? '处理中' : isSpeaking ? '正在朗读' : isListening ? '正在聆听' : '就绪'}
              </span>
            </div>
          </div>
          
          <AudioVisualizer isActive={isSpeaking || isListening} color={persona.color} />
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-6 space-y-2 scroll-smooth pb-12">
          {messages.map((m) => (
            <MessageBubble 
              key={m.id} 
              message={m} 
              isAI={m.role === 'assistant'} 
              color={persona.color}
              onPlaySuggested={playAISpeech}
              onPlayMessage={playAISpeech}
            />
          ))}
          {/* 中间结果展示 */}
          {interimText && (
             <div className="flex justify-end mb-4">
                <div className={`px-4 py-3 rounded-2xl rounded-tr-none bg-${persona.color}-600/60 text-white text-sm leading-relaxed italic animate-pulse`}>
                   {interimText}...
                </div>
             </div>
          )}
          {error && (
            <div className="p-3 bg-red-50 text-red-600 rounded-xl text-center text-[11px] font-bold border border-red-100 mx-6 mb-4">
              <i className="fas fa-exclamation-triangle mr-2"></i> {error}
            </div>
          )}
        </div>

        {/* 固定状态提示栏 */}
        {isProcessing && (
          <div className="absolute bottom-32 left-6 animate-in slide-in-from-bottom-2 duration-300 z-20">
             <div className="bg-white/90 backdrop-blur border border-blue-100 px-4 py-2 rounded-full flex items-center gap-3 shadow-lg ring-4 ring-blue-50/50">
                <div className="flex gap-1">
                  <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-pulse"></div>
                  <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-pulse delay-75"></div>
                  <div className="w-1.5 h-1.5 bg-blue-600 rounded-full animate-pulse delay-150"></div>
                </div>
                <span className="text-[10px] text-blue-600 font-bold uppercase tracking-widest whitespace-nowrap">AI 正在深度识别语音并生成回复...</span>
             </div>
          </div>
        )}

        <div className="p-6 bg-white border-t border-gray-100 z-30">
          <form onSubmit={handleSendMessage} className="max-w-4xl mx-auto flex items-end gap-3">
            <div className="flex-1 relative">
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={isListening ? "正在通过 Gemini AI 级精度聆听..." : "输入消息或点击麦克风说话..."}
                className={`w-full bg-gray-50 border border-gray-100 rounded-2xl px-5 py-4 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/10 focus:border-blue-500 transition-all resize-none max-h-32 ${isListening ? 'bg-red-50/30 border-red-100 shadow-inner ring-2 ring-red-100' : ''}`}
                rows={1}
              />
              <div className="absolute right-3 bottom-3 flex items-center gap-2">
                <button 
                  type="button"
                  onClick={toggleListening}
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${isListening ? 'bg-red-500 text-white shadow-lg shadow-red-200 scale-110' : 'text-gray-400 hover:text-blue-500 hover:bg-blue-50'}`}
                  title={isListening ? "完成说话" : "高精度语音输入"}
                >
                  <i className={`fas ${isListening ? 'fa-check text-xs' : 'fa-microphone'}`}></i>
                </button>
              </div>
            </div>
            
            <button
              type="submit"
              disabled={isProcessing || (!inputText.trim() && !interimText.trim() && !isListening)}
              className={`h-14 px-8 rounded-2xl font-bold text-sm transition-all flex items-center gap-2
                ${isProcessing || (!inputText.trim() && !interimText.trim() && !isListening)
                  ? 'bg-gray-100 text-gray-400' 
                  : `bg-${persona.color}-600 text-white shadow-lg shadow-${persona.color}-100 hover:scale-[1.02] active:scale-[0.98]`}`}
            >
              <span>{isProcessing ? '处理中' : (isListening ? '说完了' : '发送')}</span>
              <i className={`fas ${isProcessing ? 'fa-spinner animate-spin' : 'fa-paper-plane'} text-xs`}></i>
            </button>
          </form>
          <div className="flex justify-center gap-8 mt-4">
            <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest flex items-center gap-2">
              <i className="fas fa-microchip text-blue-500"></i> Gemini AI 协同识别
            </span>
            <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest flex items-center gap-2">
              <i className="fas fa-language text-gray-400"></i> 双语上下文纠错
            </span>
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;
