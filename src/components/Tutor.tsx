import { useEffect, useState } from 'react';
import { useLab } from '../state/LabContext';
import { localTutorProvider, type TutorContext } from '../sim/tutor';
import type { Lesson, RepairMission } from '../sim/types';
import { Icon } from './Icon';
import { Button } from './ui';

interface Message { id: number; role: 'tutor' | 'student'; text: string }

export function Tutor({ lesson, mission, compact = false }: { lesson?: Lesson; mission?: RepairMission; compact?: boolean }) {
  const { circuit, simulation, selectedId, route } = useLab();
  const greeting = mission ? `I’ll help you diagnose ${mission.device}. Start with a safe measurement and form one hypothesis at a time.` : lesson ? `I’ll help with ${lesson.title}. Ask for an explanation, a prediction prompt, or the next measurement.` : 'I can explain the current circuit, suggest a measurement, or review a repair hypothesis. No API key is needed.';
  const [messages, setMessages] = useState<Message[]>([{ id: 1, role: 'tutor', text: greeting }]);
  useEffect(() => { setMessages([{ id: 1, role: 'tutor', text: greeting }]); }, [greeting]);
  const [input, setInput] = useState('');
  const context: TutorContext = { circuit, simulation, selectedComponentId: selectedId, lesson, mission, route };
  const send = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const student: Message = { id: Date.now(), role: 'student', text: clean };
    const response: Message = { id: Date.now() + 1, role: 'tutor', text: localTutorProvider.respond(clean, context) };
    setMessages((current) => [...current.slice(-7), student, response]);
    setInput('');
  };
  return <aside className={`tutor ${compact ? 'tutor-compact' : ''}`}><div className="tutor-heading"><span className="tutor-avatar"><Icon name="hint" size={18} /></span><div><span className="eyebrow">CONTEXTUAL TUTOR · LOCAL</span><h2>{lesson ? lesson.title : mission ? mission.device : 'Lab guide'}</h2></div><span className="local-badge">RULE-BASED</span></div><div className="tutor-messages">{messages.map((message) => <div key={message.id} className={`tutor-message ${message.role}`}><span>{message.role === 'tutor' ? 'TUTOR' : 'YOU'}</span><p>{message.text}</p></div>)}</div><div className="tutor-quick-actions"><button onClick={() => send('Explain this circuit')}>Explain circuit</button><button onClick={() => send('What is the next measurement?')}>Next measurement</button><button onClick={() => send('Help me predict the outcome')}>Predict outcome</button>{mission && <button onClick={() => send('Help me diagnose this fault')}>Diagnosis hint</button>}</div><form className="tutor-input" onSubmit={(event) => { event.preventDefault(); send(input); }}><input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about this circuit…" aria-label="Ask the local tutor" /><Button size="small" variant="primary" type="submit" icon="arrow">Send</Button></form><p className="tutor-footnote">Local rules use the current lesson and solved circuit. Future provider adapters can be added without changing core labs.</p></aside>;
}
