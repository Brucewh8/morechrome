import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Copy, Edit2, Play, Plus, Settings, ShieldAlert, Square, Trash2 } from 'lucide-react';
import ProfileForm from './components/ProfileForm';
import ProxyManagerModal from './components/ProxyManagerModal';
import SettingsModal from './components/SettingsModal';
import { API_BASE } from './config';

const POLL_INTERVAL_ACTIVE_MS = 10000;
const POLL_INTERVAL_HIDDEN_MS = 30000;

function formatProxyAddress(proxy) {
  return `${proxy.type}://${proxy.host}:${proxy.port}`;
}

function App() {
  const [profiles, setProfiles] = useState([]);
  const [proxies, setProxies] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isProxyManagerOpen, setIsProxyManagerOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchProfiles = async () => {
    try {
      const res = await axios.get(`${API_BASE}/profiles`);
      setProfiles(res.data);
    } catch (e) {
      console.error('Failed to fetch profiles', e);
    }
  };

  const fetchProxies = async () => {
    try {
      const res = await axios.get(`${API_BASE}/proxies`);
      setProxies(res.data);
    } catch (e) {
      console.error('Failed to fetch proxies', e);
    }
  };

  const fetchInitialData = async () => {
    setLoading(true);
    try {
      await Promise.all([fetchProfiles(), fetchProxies()]);
    } finally {
      setLoading(false);
    }
  };

  const refreshProfileAndProxyData = async () => {
    await Promise.all([fetchProfiles(), fetchProxies()]);
  };

  useEffect(() => {
    fetchInitialData();

    let cancelled = false;
    let timerId = null;

    const getNextInterval = () =>
      document.visibilityState === 'visible' ? POLL_INTERVAL_ACTIVE_MS : POLL_INTERVAL_HIDDEN_MS;

    const scheduleNext = () => {
      if (cancelled) return;
      timerId = setTimeout(tick, getNextInterval());
    };

    const tick = async () => {
      await fetchProfiles();
      scheduleNext();
    };

    const handleVisibilityChange = () => {
      if (cancelled) return;
      if (timerId) clearTimeout(timerId);
      scheduleNext();
    };

    scheduleNext();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  const handleLaunch = async (id) => {
    try {
      await axios.post(`${API_BASE}/profiles/${id}/launch`);
      await fetchProfiles();
    } catch (e) {
      alert(e.response?.data?.error || 'Launch failed');
    }
  };

  const handleClose = async (id) => {
    try {
      await axios.post(`${API_BASE}/profiles/${id}/close`);
      await fetchProfiles();
    } catch (e) {
      alert(e.response?.data?.error || 'Close failed');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Are you sure you want to delete this profile? All cookies will be lost.')) return;
    try {
      await axios.delete(`${API_BASE}/profiles/${id}`);
      await refreshProfileAndProxyData();
    } catch (e) {
      alert(e.response?.data?.error || 'Delete failed');
    }
  };

  const handleSaveProfile = async (data) => {
    try {
      if (editingProfile) {
        await axios.put(`${API_BASE}/profiles/${editingProfile.id}`, data);
      } else {
        await axios.post(`${API_BASE}/profiles`, data);
      }
      setIsModalOpen(false);
      setEditingProfile(null);
      await refreshProfileAndProxyData();
    } catch (e) {
      alert(e.response?.data?.error || 'Failed to save profile');
    }
  };

  const handleCreateProxy = async (data) => {
    await axios.post(`${API_BASE}/proxies`, data);
    await refreshProfileAndProxyData();
  };

  const handleUpdateProxy = async (id, data) => {
    await axios.put(`${API_BASE}/proxies/${id}`, data);
    await refreshProfileAndProxyData();
  };

  const handleDeleteProxy = async (id) => {
    await axios.delete(`${API_BASE}/proxies/${id}`);
    await refreshProfileAndProxyData();
  };

  return (
    <div className="min-h-screen bg-slate-50 p-8">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col gap-4 mb-8 md:flex-row md:justify-between md:items-center">
          <div>
            <h1 className="text-3xl font-bold text-slate-800">MoreChrome Panel</h1>
            <p className="text-slate-500 text-sm mt-1">Multi-profile Chromium Manager</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => setIsProxyManagerOpen(true)}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-4 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-sm"
            >
              <ShieldAlert size={20} />
              <span>Proxies</span>
            </button>
            <button
              onClick={() => setIsSettingsOpen(true)}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-4 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-sm"
            >
              <Settings size={20} />
              <span>Settings</span>
            </button>
            <button
              onClick={() => { setEditingProfile(null); setIsModalOpen(true); }}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-sm"
            >
              <Plus size={20} />
              <span>New Profile</span>
            </button>
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-sm font-semibold">
                <th className="p-4 w-6">Status</th>
                <th className="p-4">Profile Name</th>
                <th className="p-4 hidden md:table-cell">Notes</th>
                <th className="p-4">Proxy</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan="5" className="p-8 text-center text-slate-500">Loading profiles...</td></tr>}
              {!loading && profiles.length === 0 && (
                <tr><td colSpan="5" className="p-8 text-center text-slate-500">No profiles generated yet. Click 'New Profile' to start.</td></tr>
              )}

              {profiles.map(profile => (
                <tr key={profile.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors group">
                  <td className="p-4 text-center">
                    <div className={`w-3 h-3 rounded-full mx-auto ${profile.status === 'running' ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]' : 'bg-slate-300'}`}></div>
                  </td>
                  <td className="p-4">
                    <div className="font-medium text-slate-800">{profile.name}</div>
                    <div
                      className="text-xs text-slate-400 font-mono mt-1 w-max flex items-center gap-1 cursor-pointer group/copyid transition-colors hover:text-indigo-500"
                      onClick={() => { navigator.clipboard.writeText(profile.id); alert(`Profile ID 已经复制到剪贴板！\n${profile.id}`); }}
                      title="点击一键复制 Profile ID 给 Python 调用"
                    >
                      ID: {profile.id}
                      <Copy size={12} className="opacity-0 group-hover/copyid:opacity-100 transition-opacity" />
                    </div>
                  </td>
                  <td className="p-4 text-slate-500 text-sm hidden md:table-cell">
                    {profile.notes || '-'}
                  </td>
                  <td className="p-4">
                    {profile.proxy && profile.proxy.host ? (
                      <div className="space-y-1">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-100">
                          {profile.proxy.username ? <ShieldAlert size={12} /> : null}
                          {profile.proxy.name || `${profile.proxy.host}:${profile.proxy.port}`}
                        </span>
                        <div className="text-xs text-slate-400 font-mono break-all">
                          {formatProxyAddress(profile.proxy)}
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-400 text-sm">Direct</span>
                    )}
                  </td>
                  <td className="p-4 text-right space-x-2">
                    {profile.status === 'running' && profile.wsEndpoint && (
                      <button onClick={() => { navigator.clipboard.writeText(profile.wsEndpoint); alert('WebSocket URL copied! You can now paste this into your Python Playwright or Selenium script to control this browser.'); }} className="p-2 text-indigo-500 hover:bg-indigo-50 rounded-lg transition-colors inline-block" title="Copy Python Automation WS URL">
                        <Copy size={18} />
                      </button>
                    )}
                    {profile.status === 'running' ? (
                      <button onClick={() => handleClose(profile.id)} className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors inline-block" title="Stop">
                        <Square size={18} />
                      </button>
                    ) : (
                      <button onClick={() => handleLaunch(profile.id)} className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors inline-block" title="Launch">
                        <Play size={18} />
                      </button>
                    )}

                    <button
                      onClick={() => { setEditingProfile(profile); setIsModalOpen(true); }}
                      className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors inline-block"
                      title="Edit"
                    >
                      <Edit2 size={18} />
                    </button>

                    <button
                      onClick={() => handleDelete(profile.id)}
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors inline-block"
                      title="Delete"
                    >
                      <Trash2 size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <ProfileForm
          initialData={editingProfile}
          proxies={proxies}
          onClose={() => { setIsModalOpen(false); setEditingProfile(null); }}
          onSave={handleSaveProfile}
        />
      )}

      {isProxyManagerOpen && (
        <ProxyManagerModal
          proxies={proxies}
          onClose={() => setIsProxyManagerOpen(false)}
          onCreate={handleCreateProxy}
          onUpdate={handleUpdateProxy}
          onDelete={handleDeleteProxy}
        />
      )}

      {isSettingsOpen && (
        <SettingsModal
          onClose={() => setIsSettingsOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
