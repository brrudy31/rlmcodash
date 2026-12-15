'use client';

import { useEffect, useState } from 'react';
import { Phone, MessageSquare, Mail } from 'lucide-react';
import { followUpStatus } from '@/lib/follow-up';

interface Contact {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  buy_timeline: string | null;
  budget_range: string | null;
  lead_stars: number | null;
  contact_count: number;
  last_contacted_at: string | null;
  status: string | null;
  source: string | null;
  working_with_agent: number | null;
}

export default function CallPage() {
  const [queue, setQueue] = useState<Contact[]>([]);
  const [index, setIndex] = useState(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    const rows = await fetch('/api/clients').then((r) => r.json());
    const list = (Array.isArray(rows) ? rows : []).filter((c: Contact) => {
      if (c.working_with_agent) return false;
      const status = followUpStatus(c);
      return status?.tone === 'now' || status?.tone === 'soon';
    }) as Contact[];
    setQueue(list);
    setIndex(0);
  }

  useEffect(() => { load(); }, []);

  const current = queue[index];

  async function log(outcome: string) {
    if (!current) return;
    setBusy(true);
    await fetch(`/api/clients/${current.id}/contacts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'call', outcome, notes: note }),
    });
    setNote('');
    setBusy(false);
    setIndex((n) => n + 1);
  }

  async function send(channel: 'sms' | 'email') {
    if (!current) return;
    setBusy(true);
    setMessage('');
    const res = await fetch('/api/follow-up', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: current.id, channel, step: 'manual' }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setMessage(res.ok ? `Sent: ${data.preview}` : (data.error || 'Could not send'));
    if (res.ok) setIndex((n) => n + 1);
  }

  if (!current) {
    return (
      <div className="p-6 lg:p-8 max-w-xl">
        <h1 className="text-2xl font-bold text-white">Call</h1>
        <p className="text-navy-400 mt-3">Nobody is due. New unrepresented visitors and overdue follow-ups show up here.</p>
      </div>
    );
  }

  const first = current.name.split(' ')[0];
  const opener = `Hi ${first}, this is Ben with RLM&CO.`;
  const digits = (current.phone || '').replace(/[^\d+]/g, '');

  return (
    <div className="p-6 lg:p-8 max-w-xl">
      <p className="text-navy-500 text-sm">{index + 1} of {queue.length}</p>
      <h1 className="text-3xl font-bold text-white mt-1">{current.name}</h1>
      <p className="text-navy-300 mt-2">{current.phone || 'No phone'}{current.email ? ` · ${current.email}` : ''}</p>
      <div className="flex flex-wrap gap-2 mt-3 text-sm text-navy-300">
        {current.buy_timeline && <span className="border border-navy-600 rounded-full px-3 py-1">{current.buy_timeline}</span>}
        {current.budget_range && <span className="border border-navy-600 rounded-full px-3 py-1">{current.budget_range}</span>}
        {current.lead_stars != null && <span className="border border-navy-600 rounded-full px-3 py-1">{current.lead_stars} stars</span>}
      </div>
      {current.notes && <p className="text-navy-400 text-sm mt-4 italic">&ldquo;{current.notes}&rdquo;</p>}
      <p className="text-white mt-6">{opener}</p>

      <div className="grid grid-cols-2 gap-2 mt-6">
        {digits && (
          <a href={`tel:${digits}`} className="flex items-center justify-center gap-2 bg-white text-navy-900 font-semibold rounded-lg py-3">
            <Phone className="w-4 h-4" /> Call
          </a>
        )}
        <button disabled={busy} onClick={() => send('sms')} className="flex items-center justify-center gap-2 border border-navy-500 text-white rounded-lg py-3 disabled:opacity-40">
          <MessageSquare className="w-4 h-4" /> Text
        </button>
        <button disabled={busy} onClick={() => send('email')} className="flex items-center justify-center gap-2 border border-navy-500 text-white rounded-lg py-3 disabled:opacity-40">
          <Mail className="w-4 h-4" /> Email
        </button>
      </div>
      {message && <p className="text-sm text-navy-200 mt-3">{message}</p>}

      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        placeholder="What happened on the call"
        className="w-full mt-4 bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-white text-sm"
      />
      <div className="grid grid-cols-3 gap-2 mt-3">
        {['no_answer', 'answered', 'responded'].map((outcome) => (
          <button key={outcome} disabled={busy} onClick={() => log(outcome)} className="border border-navy-500 text-navy-200 rounded-lg py-2 text-sm capitalize disabled:opacity-40">
            {outcome.replace('_', ' ')}
          </button>
        ))}
      </div>
    </div>
  );
}
