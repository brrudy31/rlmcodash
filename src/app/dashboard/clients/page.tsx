'use client';

import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, UserX, Search, Home, ChevronDown, ChevronUp, Phone, MessageSquare, CheckCircle, Home as HomeIcon, UserCheck, UserMinus, Star } from 'lucide-react';
import Modal from '@/components/Modal';
import { followUpStatus, timelineRank } from '@/lib/follow-up';
import { phoneKey } from '@/lib/phone';

const STATUS_OPTIONS = [
  { value: '', label: 'No Status', color: 'text-navy-400' },
  { value: 'converted_buyer', label: 'Converted — Buyer', color: 'text-white' },
  { value: 'converted_seller', label: 'Converted — Seller', color: 'text-white' },
  { value: 'in_progress', label: 'In Progress', color: 'text-navy-300' },
  { value: 'lost', label: 'Lost', color: 'text-red-400' },
];

function statusLabel(val: string | null) {
  return STATUS_OPTIONS.find((s) => s.value === (val ?? '')) ?? STATUS_OPTIONS[0];
}

const STAR_LABELS: Record<number, string> = {
  5: 'Knows what they want, actively engaging back & forth',
  4: 'Knows a bit, just not ready yet',
  3: 'Figuring it out, actually engaging in conversations',
  2: 'Somewhat engaging — invite to sit down & explain the market',
  1: 'Opening texts but not responding',
  0: 'Has agent / wrong number / not reading messages',
};

function starColor(n: number) {
  if (n >= 4) return 'text-orange-400';
  if (n >= 2) return 'text-yellow-400';
  return 'text-navy-500';
}

function StarBadge({ stars }: { stars: number | null }) {
  if (stars === null) return null;
  return (
    <span className={`flex items-center gap-0.5 ${starColor(stars)}`} title={STAR_LABELS[stars]}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Star key={i} className={`w-3 h-3 ${i < stars ? 'fill-current' : 'opacity-20'}`} />
      ))}
    </span>
  );
}

interface Contact {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  source: string | null;
  open_house_id: number | null;
  working_with_agent: number | null;
  status: string | null;
  agent_name: string | null;
  agent_phone: string | null;
  agent_email: string | null;
  agent_brokerage: string | null;
  opted_out_at: string | null;
  created_at: string;
  contact_count: number;
  last_contacted_at: string | null;
  met_in_person: number;
  homes_shown_count: number;
  temperature: string | null;
  temperature_override: number;
  lead_stars: number | null;
  notes: string | null;
  buy_timeline: string | null;
  budget_range: string | null;
  signin_source: string | null;
}

interface ContactLogEntry {
  id: number;
  type: string;
  outcome: string;
  notes: string | null;
  logged_at: string;
}

interface OpenHouse {
  id: number;
  address: string;
  date: string;
}

const SOURCES = ['All', 'Open House', 'Team Referral', 'Other', 'Analytics'] as const;
type SourceFilter = (typeof SOURCES)[number];

function getFollowUpStatus(c: Contact): { label: string; color: string } | null {
  const status = followUpStatus(c);
  if (!status) return null;
  const color = status.tone === 'now' ? 'text-red-400' : status.tone === 'soon' ? 'text-orange-400' : 'text-yellow-400';
  return { label: status.label, color };
}

const empty = { name: '', email: '', phone: '', open_house_id: '' };

export default function ContactsPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [openHouses, setOpenHouses] = useState<OpenHouse[]>([]);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('All');
  const [modal, setModal] = useState<'add' | 'edit' | null>(null);
  const [editing, setEditing] = useState<Contact | null>(null);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  // Contact log modal
  const [logContact, setLogContact] = useState<Contact | null>(null);
  const [logEntries, setLogEntries] = useState<ContactLogEntry[]>([]);
  const [logForm, setLogForm] = useState({ type: 'call', outcome: 'no_answer', notes: '' });
  const [logSaving, setLogSaving] = useState(false);
  const [notesValue, setNotesValue] = useState('');
  const [notesSaving, setNotesSaving] = useState(false);
  const [showLost, setShowLost] = useState(false);
  const [hoverStar, setHoverStar] = useState<number | null>(null);

  async function load() {
    const [contactData, ohData] = await Promise.all([
      fetch('/api/clients').then((r) => r.json()),
      fetch('/api/open-houses').then((r) => r.json()),
    ]);
    setContacts(contactData);
    setOpenHouses(ohData);
  }

  useEffect(() => { load(); }, []);

  async function openLog(c: Contact) {
    const data = await fetch(`/api/clients/${c.id}/contacts`).then((r) => r.json());
    setLogEntries(Array.isArray(data) ? data : []);
    setLogContact(c);
    setNotesValue(c.notes || '');
    setLogForm({ type: 'call', outcome: 'no_answer', notes: '' });
  }

  async function saveNotes(clientId: number, value: string) {
    setNotesSaving(true);
    await fetch(`/api/clients/${clientId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: value }),
    });
    setNotesSaving(false);
    setContacts((prev) => prev.map((c) => c.id === clientId ? { ...c, notes: value || null } : c));
  }

  async function addLogEntry() {
    if (!logContact) return;
    setLogSaving(true);
    await fetch(`/api/clients/${logContact.id}/contacts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(logForm),
    });
    const data = await fetch(`/api/clients/${logContact.id}/contacts`).then((r) => r.json());
    setLogEntries(Array.isArray(data) ? data : []);
    setLogForm({ type: 'call', outcome: 'no_answer', notes: '' });
    setLogSaving(false);
    load(); // refresh temperature
  }

  async function setStars(c: Contact, stars: number) {
    const newVal = c.lead_stars === stars ? null : stars; // click same star to clear
    await fetch(`/api/clients/${c.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lead_stars: newVal }) });
    setLogContact((prev) => prev?.id === c.id ? { ...prev, lead_stars: newVal } : prev);
    setContacts((prev) => prev.map((x) => x.id === c.id ? { ...x, lead_stars: newVal } : x));
  }

  async function toggleRepresented(c: Contact) {
    await fetch(`/api/clients/${c.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ working_with_agent: !c.working_with_agent }) });
    load();
  }

  async function toggleMet(c: Contact) {
    await fetch(`/api/clients/${c.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ met_in_person: !c.met_in_person }) });
    load();
  }

  async function updateHomesShown(c: Contact, n: number) {
    await fetch(`/api/clients/${c.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ homes_shown_count: n }) });
    load();
  }

  const ohMap = Object.fromEntries(openHouses.map((h: OpenHouse) => [h.id, h]));

  // Active = not lost (unless showLost toggled on)
  const activeContacts = contacts.filter((c) => showLost || c.status !== 'lost');
  const lostCount = contacts.filter((c) => c.status === 'lost').length;

  // Star analytics (active only, rated contacts)
  const starCounts = [0, 1, 2, 3, 4, 5].map((n) => ({ n, count: activeContacts.filter((c) => c.lead_stars === n).length }));
  const ratedCount = activeContacts.filter((c) => c.lead_stars !== null).length;

  // Source conversion analytics
  const SIGNIN_SOURCES = ['Zillow', 'Redfin', 'Sign', 'Flyer', 'Agent', 'Other'];
  const sourceAnalytics = SIGNIN_SOURCES.map((src) => {
    const leads = activeContacts.filter((c) => c.signin_source === src);
    const rated = leads.filter((c) => c.lead_stars !== null);
    const avgStars = rated.length > 0 ? (rated.reduce((s, c) => s + c.lead_stars!, 0) / rated.length) : null;
    const quality = leads.filter((c) => c.lead_stars !== null && c.lead_stars >= 3).length;
    const converted = leads.filter((c) => c.status === 'converted_buyer' || c.status === 'converted_seller').length;
    return { src, total: leads.length, avgStars, quality, converted };
  }).filter((s) => s.total > 0);

  // Filter by search + source tab
  const filtered = activeContacts.filter((c) => {
    const matchesSearch = c.name.toLowerCase().includes(search.toLowerCase()) ||
      (c.email || '').toLowerCase().includes(search.toLowerCase()) ||
      (c.phone || '').includes(search);
    if (!matchesSearch) return false;
    if (sourceFilter === 'All') return true;
    if (sourceFilter === 'Open House') return c.source === 'Open House';
    if (sourceFilter === 'Team Referral') return c.source === 'team_referral';
    if (sourceFilter === 'Other') return c.source !== 'Open House' && c.source !== 'team_referral';
    return true;
  });

  const fromOpenHouse = filtered.filter((c) => c.source === 'Open House');
  const represented = fromOpenHouse.filter((c) => c.working_with_agent);
  const unrepresented = fromOpenHouse.filter((c) => !c.working_with_agent)
    .sort((a, b) => timelineRank(a.buy_timeline) - timelineRank(b.buy_timeline) || a.name.localeCompare(b.name));
  const dueToday = activeContacts.filter((c) => {
    const status = getFollowUpStatus(c);
    return status && (status.color === 'text-red-400' || status.color === 'text-orange-400');
  });
  const duplicateGroups = (() => {
    const map = new Map<string, Contact[]>();
    for (const c of activeContacts) {
      const key = phoneKey(c.phone);
      if (!key) continue;
      map.set(key, [...(map.get(key) ?? []), c]);
    }
    return [...map.values()].filter((group) => group.length > 1);
  })();
  const manual = filtered.filter((c) => c.source !== 'Open House');

  function openAdd() { setForm(empty); setError(''); setModal('add'); }

  function openEdit(c: Contact) {
    setEditing(c);
    setForm({ name: c.name, email: c.email, phone: c.phone || '', open_house_id: c.open_house_id ? String(c.open_house_id) : '' });
    setError(''); setModal('edit');
  }

  async function save() {
    setSaving(true); setError('');
    if (modal === 'edit') {
      const res = await fetch(`/api/clients/${editing!.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: form.name, email: form.email, phone: form.phone }) });
      const data = await res.json();
      if (!res.ok) { setError(data.error); setSaving(false); return; }
      await fetch(`/api/clients/${editing!.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ open_house_id: form.open_house_id ? Number(form.open_house_id) : null }),
      });
    } else {
      const res = await fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: form.name, email: form.email, phone: form.phone, open_house_id: form.open_house_id ? Number(form.open_house_id) : null }) });
      const data = await res.json();
      if (!res.ok) { setError(data.error); setSaving(false); return; }
    }
    setModal(null); setSaving(false); load();
  }

  async function confirmDelete() {
    if (!deleteId) return;
    await fetch(`/api/clients/${deleteId}`, { method: 'DELETE' });
    setDeleteId(null); load();
  }

  async function updateStatus(id: number, status: string) {
    await fetch(`/api/clients/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
    load();
  }

  function timeAgo(iso: string) {
    const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  }

  function ContactCard({ c }: { c: Contact }) {
    const hasAgent = c.agent_name || c.agent_phone || c.agent_email || c.agent_brokerage;
    const isExpanded = expanded === c.id;
    const oh = c.open_house_id ? ohMap[c.open_house_id] : null;
    const st = statusLabel(c.status);

    return (
      <div className="hover:bg-navy-750/40 transition-colors">
        <div className="flex items-start gap-3 px-4 py-3">
          <div className="w-9 h-9 rounded-full bg-navy-700 flex items-center justify-center flex-shrink-0 text-sm font-semibold text-gold-400 mt-0.5">
            {c.name.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-white font-medium text-sm">{c.name}</p>
              <StarBadge stars={c.lead_stars} />
              {oh && (
                <span className="flex items-center gap-1 text-xs bg-gold-500/15 text-gold-400 border border-gold-500/30 px-2 py-0.5 rounded-full">
                  <Home className="w-3 h-3" /> {oh.address}
                </span>
              )}
              {c.met_in_person ? (
                <span className="flex items-center gap-1 text-xs text-green-400"><CheckCircle className="w-3 h-3" /> Met</span>
              ) : null}
              {c.opted_out_at && (
                <span className="flex items-center gap-1 text-xs text-red-400"><UserX className="w-3 h-3" /> Opted Out</span>
              )}
            </div>
            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
              {c.email && <p className="text-navy-400 text-xs">{c.email}</p>}
              {c.phone && <p className="text-navy-400 text-xs">{c.phone}</p>}
              {c.contact_count > 0 && (
                <p className="text-navy-500 text-xs">{c.contact_count} contact{c.contact_count !== 1 ? 's' : ''}{c.last_contacted_at ? ` · last ${timeAgo(c.last_contacted_at)}` : ''}</p>
              )}
              {c.homes_shown_count > 0 && (
                <p className="text-navy-500 text-xs flex items-center gap-1"><HomeIcon className="w-3 h-3" /> {c.homes_shown_count} shown</p>
              )}
              {c.notes && (
                <p className="text-navy-500 text-xs italic truncate max-w-xs">&ldquo;{c.notes}&rdquo;</p>
              )}
              {c.buy_timeline && <p className="text-navy-500 text-xs">🕐 {c.buy_timeline}</p>}
              {c.budget_range && <p className="text-navy-500 text-xs">💰 {c.budget_range}</p>}
              {(() => { const fu = getFollowUpStatus(c); return fu ? <p className={`text-xs font-semibold ${fu.color}`}>⚡ {fu.label}</p> : null; })()}
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0 flex-wrap justify-end">
            {/* Homes shown quick +/- */}
            <div className="flex items-center gap-0.5 bg-navy-750 border border-navy-600 rounded-lg px-1.5 py-1 text-xs">
              <button onClick={() => updateHomesShown(c, Math.max(0, c.homes_shown_count - 1))} className="text-navy-400 hover:text-white w-4 h-4 flex items-center justify-center">−</button>
              <span className="text-navy-300 w-5 text-center">{c.homes_shown_count}</span>
              <button onClick={() => updateHomesShown(c, c.homes_shown_count + 1)} className="text-navy-400 hover:text-white w-4 h-4 flex items-center justify-center">+</button>
            </div>
            <select
              value={c.status ?? ''}
              onChange={(e) => updateStatus(c.id, e.target.value)}
              className={`text-xs bg-navy-700 border border-navy-600 rounded-lg px-2 py-1 focus:outline-none focus:border-gold-500 cursor-pointer ${st.color}`}
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            {c.source === 'Open House' && (
              <button
                onClick={() => toggleRepresented(c)}
                title={c.working_with_agent ? 'Mark as unrepresented' : 'Mark as represented'}
                className={`p-1.5 rounded transition-colors ${c.working_with_agent ? 'text-purple-400 hover:text-navy-400 hover:bg-navy-700' : 'text-navy-400 hover:text-purple-400 hover:bg-navy-700'}`}
              >
                {c.working_with_agent ? <UserMinus className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
              </button>
            )}
            {c.phone && (
              <a
                href={`sms:${c.phone.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(`Hi ${c.name.split(' ')[0]}, this is Ben with RLM&CO. Thanks for stopping by${oh ? ` ${oh.address}` : ''}.`)}`}
                title="Text this contact"
                className="p-1.5 text-navy-400 hover:text-gold-400 hover:bg-navy-700 rounded transition-colors"
              >
                <MessageSquare className="w-4 h-4" />
              </a>
            )}
            <button
              onClick={() => openLog(c)}
              title="Log contact attempt"
              className="p-1.5 text-navy-400 hover:text-gold-400 hover:bg-navy-700 rounded transition-colors"
            >
              <Phone className="w-4 h-4" />
            </button>
            {hasAgent && (
              <button
                onClick={() => setExpanded(isExpanded ? null : c.id)}
                className="p-1.5 text-navy-400 hover:text-white hover:bg-navy-700 rounded transition-colors"
                title="View agent info"
              >
                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            )}
            <button onClick={() => openEdit(c)} className="p-1.5 text-navy-400 hover:text-gold-400 hover:bg-navy-700 rounded transition-colors">
              <Pencil className="w-4 h-4" />
            </button>
            <button onClick={() => setDeleteId(c.id)} className="p-1.5 text-navy-400 hover:text-red-400 hover:bg-red-400/10 rounded transition-colors">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
        {hasAgent && isExpanded && (
          <div className="px-4 pb-3 pl-16">
            <div className="bg-navy-750 border border-navy-600 rounded-lg p-3 space-y-1">
              <p className="text-xs font-semibold text-white uppercase tracking-wide mb-2">Buyer&apos;s Agent</p>
              {c.agent_name && <p className="text-sm text-white font-medium">{c.agent_name}{c.agent_brokerage ? ` · ${c.agent_brokerage}` : ''}</p>}
              {c.agent_phone && <p className="text-xs text-navy-300">{c.agent_phone}</p>}
              {c.agent_email && <p className="text-xs text-navy-300">{c.agent_email}</p>}
            </div>
          </div>
        )}
      </div>
    );
  }

  function Section({ title, accent, items, emptyMsg }: { title: string; accent: string; items: Contact[]; emptyMsg: string }) {
    return (
      <div className="bg-navy-800 rounded-xl border border-navy-700 overflow-hidden">
        <div className="px-4 py-3 border-b border-navy-700 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${accent}`}>{items.length}</span>
        </div>
        <div className="divide-y divide-navy-750">
          {items.length === 0
            ? <p className="text-center py-8 text-navy-500 text-sm">{emptyMsg}</p>
            : items.map((c) => <ContactCard key={c.id} c={c} />)
          }
        </div>
      </div>
    );
  }

  const outcomeColor = (o: string) =>
    o === 'responded' ? 'text-green-400' : o === 'answered' ? 'text-yellow-400' : 'text-navy-500';

  return (
    <div className="p-6 lg:p-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-2xl font-bold text-white">Contacts</h2>
          <p className="text-navy-400 text-sm mt-1">
            {activeContacts.length} active &middot; {activeContacts.filter((c) => c.source === 'Open House' && !c.working_with_agent).length} unrepresented
            {lostCount > 0 && (
              <button onClick={() => setShowLost((v) => !v)} className="ml-2 text-red-400/70 hover:text-red-400 underline underline-offset-2 transition-colors">
                {showLost ? `hide ${lostCount} lost` : `+ ${lostCount} lost`}
              </button>
            )}
          </p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-2 bg-gold-500 hover:bg-gold-400 text-navy-900 font-semibold px-4 py-2.5 rounded-lg text-sm transition-colors">
          <Plus className="w-4 h-4" /> Add Contact
        </button>
      </div>

      {/* Star distribution bar */}
      {ratedCount > 0 && (
        <div className="bg-navy-800 border border-navy-700 rounded-xl p-4 mb-6">
          <p className="text-xs font-semibold text-navy-400 uppercase tracking-wide mb-3">Lead Ratings</p>
          <div className="flex items-end gap-2">
            {[5, 4, 3, 2, 1, 0].map((n) => {
              const cnt = starCounts.find((s) => s.n === n)?.count ?? 0;
              const color = n >= 4 ? 'bg-orange-400' : n >= 2 ? 'bg-yellow-400' : 'bg-navy-600';
              return (
                <div key={n} className="flex-1 flex flex-col items-center gap-1">
                  {cnt > 0 && <span className={`text-xs font-bold ${n >= 4 ? 'text-orange-400' : n >= 2 ? 'text-yellow-400' : 'text-navy-400'}`}>{cnt}</span>}
                  <div className={`w-full rounded-sm ${color} transition-all`} style={{ height: cnt > 0 ? `${Math.max(4, cnt * 12)}px` : '4px', opacity: cnt > 0 ? 1 : 0.15 }} />
                  <div className="flex gap-0.5">
                    {Array.from({ length: n || 1 }).map((_, i) => (
                      <Star key={i} className={`w-2 h-2 fill-current ${n >= 4 ? 'text-orange-400' : n >= 2 ? 'text-yellow-400' : 'text-navy-600'}`} />
                    ))}
                    {n === 0 && <span className="text-navy-600 text-xs leading-none">0</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Search + Source filter */}
      <div className="bg-navy-800 rounded-xl border border-navy-700 overflow-hidden mb-6">
        <div className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400 w-4 h-4" />
            <input
              type="text"
              placeholder="Search contacts..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-navy-750 border border-navy-600 rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-navy-400 focus:outline-none focus:border-gold-500"
            />
          </div>
          <div className="flex gap-1">
            {SOURCES.map((s) => (
              <button key={s} onClick={() => setSourceFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${sourceFilter === s ? 'bg-gold-500 text-navy-900' : 'bg-navy-750 text-navy-400 hover:text-white border border-navy-600'}`}>
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      {sourceFilter === 'Analytics' ? (
        <div className="space-y-6">
          {/* Source conversion table */}
          <div className="bg-navy-800 rounded-xl border border-navy-700 overflow-hidden">
            <div className="px-5 py-4 border-b border-navy-700">
              <h3 className="text-sm font-semibold text-white">Lead Source Performance</h3>
              <p className="text-xs text-navy-500 mt-0.5">How leads from each source convert into quality buyers</p>
            </div>
            {sourceAnalytics.length === 0 ? (
              <p className="text-center py-10 text-navy-500 text-sm">No sign-in source data yet — data populates as people sign in at open houses.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-navy-700">
                      <th className="text-left px-5 py-3 text-xs font-semibold text-navy-400 uppercase tracking-wide">Source</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-navy-400 uppercase tracking-wide">Leads</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-navy-400 uppercase tracking-wide">Avg ★</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-navy-400 uppercase tracking-wide">3★+ Quality</th>
                      <th className="text-right px-5 py-3 text-xs font-semibold text-navy-400 uppercase tracking-wide">Converted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-750">
                    {sourceAnalytics.sort((a, b) => (b.avgStars ?? 0) - (a.avgStars ?? 0)).map((row) => (
                      <tr key={row.src} className="hover:bg-navy-750/40 transition-colors">
                        <td className="px-5 py-3 font-medium text-white">{row.src}</td>
                        <td className="px-4 py-3 text-right text-navy-300">{row.total}</td>
                        <td className="px-4 py-3 text-right">
                          {row.avgStars !== null ? (
                            <span className={`font-semibold ${row.avgStars >= 4 ? 'text-orange-400' : row.avgStars >= 2.5 ? 'text-yellow-400' : 'text-navy-400'}`}>
                              {row.avgStars.toFixed(1)}
                            </span>
                          ) : <span className="text-navy-600">—</span>}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className={`font-semibold ${row.quality > 0 ? 'text-white' : 'text-navy-600'}`}>{row.quality}</span>
                          <span className="text-navy-500 text-xs ml-1">
                            {row.total > 0 ? `(${Math.round(row.quality / row.total * 100)}%)` : ''}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <span className={`font-semibold ${row.converted > 0 ? 'text-green-400' : 'text-navy-600'}`}>{row.converted}</span>
                          <span className="text-navy-500 text-xs ml-1">
                            {row.total > 0 && row.converted > 0 ? `(${Math.round(row.converted / row.total * 100)}%)` : ''}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Follow-up urgency summary */}
          {(() => {
            const overdue = activeContacts.filter((c) => { const f = getFollowUpStatus(c); return f?.color === 'text-red-400'; });
            const dueSoon = activeContacts.filter((c) => { const f = getFollowUpStatus(c); return f?.color === 'text-orange-400'; });
            const upcoming = activeContacts.filter((c) => { const f = getFollowUpStatus(c); return f?.color === 'text-yellow-400'; });
            if (!overdue.length && !dueSoon.length && !upcoming.length) return null;
            return (
              <div className="bg-navy-800 rounded-xl border border-navy-700 overflow-hidden">
                <div className="px-5 py-4 border-b border-navy-700">
                  <h3 className="text-sm font-semibold text-white">Follow-Up Priority</h3>
                </div>
                <div className="grid grid-cols-3 divide-x divide-navy-700">
                  {[
                    { label: 'Overdue', items: overdue, color: 'text-red-400' },
                    { label: 'Due Today/Tomorrow', items: dueSoon, color: 'text-orange-400' },
                    { label: 'Coming Up', items: upcoming, color: 'text-yellow-400' },
                  ].map(({ label, items, color }) => (
                    <div key={label} className="p-5">
                      <p className={`text-2xl font-bold ${color}`}>{items.length}</p>
                      <p className="text-navy-400 text-xs mt-0.5">{label}</p>
                      {items.slice(0, 3).map((c) => (
                        <p key={c.id} className="text-navy-300 text-xs mt-2 truncate">{c.name}</p>
                      ))}
                      {items.length > 3 && <p className="text-navy-600 text-xs mt-1">+{items.length - 3} more</p>}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Buyer intent breakdown */}
          {activeContacts.some((c) => c.buy_timeline) && (
            <div className="bg-navy-800 rounded-xl border border-navy-700 overflow-hidden">
              <div className="px-5 py-4 border-b border-navy-700">
                <h3 className="text-sm font-semibold text-white">Buyer Timeline Breakdown</h3>
              </div>
              <div className="p-5 grid grid-cols-2 gap-3">
                {['ASAP / Under 3 months', '3–6 months', '6–12 months', 'Just browsing'].map((t) => {
                  const count = activeContacts.filter((c) => c.buy_timeline === t).length;
                  return (
                    <div key={t} className="flex items-center justify-between bg-navy-750 border border-navy-700 rounded-lg px-3 py-2.5">
                      <span className="text-navy-300 text-xs">{t}</span>
                      <span className={`font-bold text-sm ${count > 0 ? 'text-white' : 'text-navy-600'}`}>{count}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {duplicateGroups.length > 0 && (
            <div className="bg-navy-800 border border-navy-700 rounded-xl p-4 space-y-3">
              <p className="text-sm font-semibold text-white">Same phone number</p>
              {duplicateGroups.map((group) => {
                const keep = [...group].sort((a, b) => b.contact_count - a.contact_count || ((b.lead_stars ?? -1) - (a.lead_stars ?? -1)) || a.id - b.id)[0];
                return (
                  <div key={group.map((c) => c.id).join('-')} className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-navy-300 text-sm">{group.map((c) => c.name).join(' · ')} · {group[0].phone}</p>
                    <button
                      onClick={async () => {
                        for (const other of group) {
                          if (other.id === keep.id) continue;
                          await fetch('/api/clients/merge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keepId: keep.id, dropId: other.id }) });
                        }
                        load();
                      }}
                      className="text-xs font-semibold bg-gold-500 text-navy-900 px-3 py-1.5 rounded-lg"
                    >
                      Merge into {keep.name}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {dueToday.length > 0 && sourceFilter === 'All' && (
            <Section title="Text or call today" accent="bg-red-500/15 text-red-300" items={dueToday} emptyMsg="" />
          )}
          {(sourceFilter === 'All' || sourceFilter === 'Open House') && (
            <>
              <Section title="Represented Buyers" accent="bg-navy-700/60 text-white" items={represented} emptyMsg="No represented buyers yet." />
              <Section title="Unrepresented Buyers" accent="bg-blue-500/15 text-navy-300" items={unrepresented} emptyMsg="No unrepresented buyers yet." />
            </>
          )}
          {(sourceFilter === 'All' || sourceFilter === 'Team Referral' || sourceFilter === 'Other') && manual.length > 0 && (
            <Section title="Other Contacts" accent="bg-navy-600 text-navy-300" items={manual} emptyMsg="No other contacts." />
          )}
          {filtered.length === 0 && (
            <div className="bg-navy-800 rounded-xl border border-navy-700 p-12 text-center">
              <p className="text-navy-500 text-sm">No contacts match your filters.</p>
            </div>
          )}
        </div>
      )}

      {/* Contact Log Modal */}
      {logContact && (
        <Modal title={`Contact Log — ${logContact.name}`} onClose={() => setLogContact(null)} size="lg">
          <div className="space-y-5">
            {/* Star rating picker */}
            <div>
              <p className="text-xs font-semibold text-navy-400 uppercase tracking-wide mb-2">Lead Rating</p>
              <div className="flex items-center gap-1 mb-2" onMouseLeave={() => setHoverStar(null)}>
                {[5, 4, 3, 2, 1, 0].map((n) => {
                  const active = hoverStar !== null ? n <= hoverStar : logContact.lead_stars !== null && n <= logContact.lead_stars;
                  const col = n >= 4 ? 'text-orange-400' : n >= 2 ? 'text-yellow-400' : 'text-navy-500';
                  return (
                    <button
                      key={n}
                      onMouseEnter={() => setHoverStar(n)}
                      onClick={() => setStars(logContact, n)}
                      title={`${n} star${n !== 1 ? 's' : ''} — ${STAR_LABELS[n]}`}
                      className={`transition-transform hover:scale-110 ${active ? col : 'text-navy-700'}`}
                    >
                      <Star className={`w-6 h-6 ${active ? 'fill-current' : ''}`} />
                    </button>
                  );
                })}
                {logContact.lead_stars !== null && (
                  <button onClick={async () => {
                    await fetch(`/api/clients/${logContact.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lead_stars: null }) });
                    setLogContact((p) => p ? { ...p, lead_stars: null } : p);
                    setContacts((prev) => prev.map((x) => x.id === logContact.id ? { ...x, lead_stars: null } : x));
                  }} className="ml-1 text-navy-600 hover:text-navy-400 text-xs">clear</button>
                )}
              </div>
              {(hoverStar !== null || logContact.lead_stars !== null) && (
                <p className="text-xs text-navy-400 italic">
                  {STAR_LABELS[hoverStar ?? logContact.lead_stars!]}
                </p>
              )}
            </div>

            {/* Client notes */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-navy-400 uppercase tracking-wide">Notes</label>
                {notesSaving && <span className="text-xs text-navy-500 italic">Saving…</span>}
              </div>
              <textarea
                value={notesValue}
                onChange={(e) => setNotesValue(e.target.value)}
                onBlur={() => logContact && saveNotes(logContact.id, notesValue)}
                rows={4}
                placeholder="Appearance, preferences, what they're looking for, conversation notes…"
                className="w-full bg-navy-750 border border-navy-600 rounded-xl px-3 py-2.5 text-white placeholder-navy-500 text-sm focus:outline-none focus:border-gold-500 resize-none"
              />
            </div>

            {/* Buyer intent */}
            {(logContact.buy_timeline || logContact.budget_range) && (
              <div className="flex gap-3 flex-wrap">
                {logContact.buy_timeline && (
                  <span className="text-xs bg-navy-750 border border-navy-600 text-navy-300 px-3 py-1.5 rounded-full">🕐 {logContact.buy_timeline}</span>
                )}
                {logContact.budget_range && (
                  <span className="text-xs bg-navy-750 border border-navy-600 text-navy-300 px-3 py-1.5 rounded-full">💰 {logContact.budget_range}</span>
                )}
              </div>
            )}

            {/* Met in person + homes shown */}
            <div className="flex items-center gap-4 flex-wrap text-sm">
              <label className="flex items-center gap-2 cursor-pointer">
                <div onClick={() => { toggleMet(logContact); setLogContact((prev) => prev ? { ...prev, met_in_person: prev.met_in_person ? 0 : 1 } : prev); }}
                  className={`w-5 h-5 rounded border flex items-center justify-center flex-shrink-0 transition-colors ${logContact.met_in_person ? 'bg-white border-white' : 'border-navy-500'}`}>
                  {Boolean(logContact.met_in_person) && <svg className="w-3 h-3 text-navy-900" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                </div>
                <span className="text-navy-300">Met in person</span>
              </label>
              <div className="flex items-center gap-2 text-navy-300">
                <HomeIcon className="w-4 h-4 text-navy-400" />
                <span className="text-xs text-navy-400">Homes shown:</span>
                <button onClick={() => { const n = Math.max(0, logContact.homes_shown_count - 1); updateHomesShown(logContact, n); setLogContact((p) => p ? { ...p, homes_shown_count: n } : p); }} className="text-navy-400 hover:text-white">−</button>
                <span className="font-semibold">{logContact.homes_shown_count}</span>
                <button onClick={() => { const n = logContact.homes_shown_count + 1; updateHomesShown(logContact, n); setLogContact((p) => p ? { ...p, homes_shown_count: n } : p); }} className="text-navy-400 hover:text-white">+</button>
              </div>
            </div>

            {/* New log entry form */}
            <div className="bg-navy-750 border border-navy-600 rounded-xl p-4">
              <p className="text-xs font-semibold text-navy-400 uppercase tracking-wide mb-3">Log New Contact</p>
              <div className="grid grid-cols-2 gap-3 mb-3">
                <div>
                  <label className="text-xs text-navy-400 mb-1 block">Type</label>
                  <select value={logForm.type} onChange={(e) => setLogForm((p) => ({ ...p, type: e.target.value }))}
                    className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-gold-500">
                    <option value="call">📞 Call</option>
                    <option value="text">💬 Text</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-navy-400 mb-1 block">Outcome</label>
                  <select value={logForm.outcome} onChange={(e) => setLogForm((p) => ({ ...p, outcome: e.target.value }))}
                    className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-gold-500">
                    <option value="no_answer">No Answer</option>
                    <option value="answered">Answered</option>
                    <option value="responded">Responded ✓</option>
                  </select>
                </div>
              </div>
              <textarea value={logForm.notes} onChange={(e) => setLogForm((p) => ({ ...p, notes: e.target.value }))} rows={2}
                placeholder="Notes (optional)..."
                className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-white placeholder-navy-500 text-sm focus:outline-none focus:border-gold-500 resize-none mb-3" />
              <button onClick={addLogEntry} disabled={logSaving}
                className="w-full bg-gold-500 hover:bg-gold-400 disabled:opacity-50 text-navy-900 font-semibold py-2 rounded-lg text-sm transition-colors">
                {logSaving ? 'Logging…' : 'Log Contact'}
              </button>
            </div>

            {/* Timeline */}
            {logEntries.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-navy-400 uppercase tracking-wide mb-3">History ({logEntries.length})</p>
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {logEntries.map((e) => (
                    <div key={e.id} className="flex items-start gap-3 bg-navy-750 border border-navy-700 rounded-lg px-3 py-2.5">
                      <div className="flex-shrink-0 mt-0.5">
                        {e.type === 'call' ? <Phone className="w-3.5 h-3.5 text-navy-400" /> : <MessageSquare className="w-3.5 h-3.5 text-navy-400" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-white text-xs font-medium capitalize">{e.type}</span>
                          <span className={`text-xs font-semibold capitalize ${outcomeColor(e.outcome)}`}>{e.outcome.replace('_', ' ')}</span>
                        </div>
                        {e.notes && <p className="text-navy-400 text-xs mt-0.5">{e.notes}</p>}
                      </div>
                      <span className="text-navy-600 text-xs flex-shrink-0">{new Date(e.logged_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {logEntries.length === 0 && (
              <p className="text-navy-500 text-xs text-center py-2">No contact history yet.</p>
            )}
          </div>
        </Modal>
      )}

      {modal && (
        <Modal title={modal === 'add' ? 'Add Contact' : 'Edit Contact'} onClose={() => setModal(null)}>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-navy-300 mb-1.5">Full Name</label>
              <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full bg-navy-750 border border-navy-600 rounded-lg px-4 py-2.5 text-white placeholder-navy-400 focus:outline-none focus:border-gold-500 text-sm"
                placeholder="Jane Smith" autoFocus />
            </div>
            <div>
              <label className="block text-sm font-medium text-navy-300 mb-1.5">Email Address <span className="text-navy-500 font-normal">(optional)</span></label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full bg-navy-750 border border-navy-600 rounded-lg px-4 py-2.5 text-white placeholder-navy-400 focus:outline-none focus:border-gold-500 text-sm"
                placeholder="jane@example.com" />
            </div>
            <div>
              <label className="block text-sm font-medium text-navy-300 mb-1.5">Phone <span className="text-navy-500">(optional)</span></label>
              <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full bg-navy-750 border border-navy-600 rounded-lg px-4 py-2.5 text-white placeholder-navy-400 focus:outline-none focus:border-gold-500 text-sm"
                placeholder="215-555-0100" />
            </div>
            <div>
              <label className="block text-sm font-medium text-navy-300 mb-1.5">Open House <span className="text-navy-500">(where you met them)</span></label>
              <select value={form.open_house_id} onChange={(e) => setForm({ ...form, open_house_id: e.target.value })}
                className="w-full bg-navy-750 border border-navy-600 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-gold-500 text-sm">
                <option value="">— Not from an open house —</option>
                {openHouses.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.address} ({new Date(h.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})
                  </option>
                ))}
              </select>
            </div>
            {error && <p className="text-red-400 text-sm">{error}</p>}
            <div className="flex gap-3 pt-2">
              <button onClick={() => setModal(null)} className="flex-1 border border-navy-600 text-navy-300 hover:text-white hover:border-navy-500 py-2.5 rounded-lg text-sm transition-colors">Cancel</button>
              <button onClick={save} disabled={saving || !form.name.trim()}
                className="flex-1 bg-gold-500 hover:bg-gold-400 disabled:opacity-50 text-navy-900 font-semibold py-2.5 rounded-lg text-sm transition-colors">
                {saving ? 'Saving...' : modal === 'add' ? 'Add Contact' : 'Save Changes'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {deleteId && (
        <Modal title="Delete Contact" onClose={() => setDeleteId(null)} size="sm">
          <p className="text-navy-300 text-sm mb-6">Are you sure you want to delete this contact? This cannot be undone.</p>
          <div className="flex gap-3">
            <button onClick={() => setDeleteId(null)} className="flex-1 border border-navy-600 text-navy-300 hover:text-white py-2.5 rounded-lg text-sm transition-colors">Cancel</button>
            <button onClick={confirmDelete} className="flex-1 bg-red-500 hover:bg-red-400 text-white font-semibold py-2.5 rounded-lg text-sm transition-colors">Delete</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
