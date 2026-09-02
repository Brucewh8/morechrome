import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Copy, Edit2, Play, Plus, Settings, ShieldAlert, Square, Trash2 } from 'lucide-react';
import ProfileForm from './components/ProfileForm';
import ProxyManagerModal from './components/ProxyManagerModal';
import SettingsModal from './components/SettingsModal';
import { API_BASE } from './config';
import {
  PROFILE_VIEW_ALL,
  PROFILE_VIEW_RUNNING,
  getBatchCloseButtonState,
  getSelectableRunningProfileIds,
  getVisibleProfiles
} from './profileView';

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
  const [profileView, setProfileView] = useState(PROFILE_VIEW_ALL);
  const [selectedProfileIds, setSelectedProfileIds] = useState([]);
  const [isBatchClosing, setIsBatchClosing] = useState(false);
  const [batchCloseFeedback, setBatchCloseFeedback] = useState(null);

  const visibleProfiles = useMemo(
    () => getVisibleProfiles(profiles, profileView),
    [profiles, profileView]
  );
  const selectableRunningProfileIds = useMemo(
    () => getSelectableRunningProfileIds(profiles),
    [profiles]
  );
  const selectableRunningProfileIdSet = useMemo(
    () => new Set(selectableRunningProfileIds),
    [selectableRunningProfileIds]
  );
  const visibleProfileIds = useMemo(
    () => visibleProfiles.map(profile => profile.id),
    [visibleProfiles]
  );
  const visibleProfileIdSet = useMemo(
    () => new Set(visibleProfileIds),
    [visibleProfileIds]
  );
  const selectedRunningProfileIds = useMemo(
    () => selectedProfileIds.filter(id => selectableRunningProfileIdSet.has(id)),
    [selectedProfileIds, selectableRunningProfileIdSet]
  );
  const selectedVisibleProfileIds = useMemo(
    () => selectedRunningProfileIds.filter(id => visibleProfileIdSet.has(id)),
    [selectedRunningProfileIds, visibleProfileIdSet]
  );
  const isRunningView = profileView === PROFILE_VIEW_RUNNING;
  const isAllVisibleSelected =
    isRunningView && visibleProfiles.length > 0 && selectedVisibleProfileIds.length === visibleProfiles.length;
  const batchCloseButtonState = getBatchCloseButtonState(selectedRunningProfileIds.length, isBatchClosing);
  const selectColumnCount = isRunningView ? 1 : 0;
  const tableColumnCount = 5 + selectColumnCount;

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

  useEffect(() => {
    setSelectedProfileIds(prev => {
      const next = prev.filter(id => selectableRunningProfileIdSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [selectableRunningProfileIdSet]);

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

  const handleBatchClose = async () => {
    const idsToClose = selectedRunningProfileIds;
    if (idsToClose.length === 0) return;

    try {
      setIsBatchClosing(true);
      setBatchCloseFeedback(null);
      const res = await axios.post(`${API_BASE}/profiles/batch-close`, { ids: idsToClose });
      await fetchProfiles();

      if (res.data?.errors?.length) {
        const failedIds = res.data.errors.map(item => item.id);
        setSelectedProfileIds(failedIds);
        setBatchCloseFeedback({
          type: 'error',
          text: `已结束 ${res.data.closedIds?.length || 0} 个环境，${res.data.errors.length} 个环境关闭失败。`
        });
      } else {
        setSelectedProfileIds([]);
        setBatchCloseFeedback({
          type: 'success',
          text: `已结束 ${res.data?.closedIds?.length || idsToClose.length} 个环境。`
        });
      }
    } catch (e) {
      setBatchCloseFeedback({
        type: 'error',
        text: e.response?.data?.error || 'Batch close failed'
      });
    } finally {
      setIsBatchClosing(false);
    }
  };

  const handleProfileViewChange = (nextView) => {
    setProfileView(nextView);
    setBatchCloseFeedback(null);
    if (nextView !== PROFILE_VIEW_RUNNING) {
      setSelectedProfileIds([]);
    }
  };

  const handleSelectProfile = (id, checked) => {
    setBatchCloseFeedback(null);
    setSelectedProfileIds(prev => {
      if (checked) {
        return prev.includes(id) ? prev : [...prev, id];
      }
      return prev.filter(profileId => profileId !== id);
    });
  };

  const handleSelectVisibleProfiles = (checked) => {
    setBatchCloseFeedback(null);
    setSelectedProfileIds(prev => {
      if (checked) {
        return Array.from(new Set([...prev, ...visibleProfileIds]));
      }
      return prev.filter(id => !visibleProfileIdSet.has(id));
    });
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

        <div className="flex flex-col gap-3 mb-4 md:flex-row md:items-center md:justify-between">
          <div className="inline-flex w-fit rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => handleProfileViewChange(PROFILE_VIEW_ALL)}
              className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${profileView === PROFILE_VIEW_ALL ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              全部环境
            </button>
            <button
              type="button"
              onClick={() => handleProfileViewChange(PROFILE_VIEW_RUNNING)}
              className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${isRunningView ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              已运行环境
            </button>
          </div>

          {isRunningView && (
            <button
              type="button"
              onClick={handleBatchClose}
              disabled={batchCloseButtonState.disabled}
              className="w-fit bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-sm"
            >
              <Square size={18} />
              <span>{batchCloseButtonState.label}</span>
              {selectedRunningProfileIds.length > 0 && (
                <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs font-semibold">
                  {selectedRunningProfileIds.length}
                </span>
              )}
            </button>
          )}
        </div>

        {isRunningView && batchCloseFeedback && (
          <div
            className={`mb-4 rounded-lg border px-4 py-3 text-sm ${batchCloseFeedback.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700'}`}
            role="status"
          >
            {batchCloseFeedback.text}
          </div>
        )}

        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <table className="w-full table-fixed text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-sm font-semibold">
                {isRunningView && (
                  <th className="p-4 w-12">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                      checked={isAllVisibleSelected}
                      disabled={visibleProfiles.length === 0}
                      onChange={event => handleSelectVisibleProfiles(event.target.checked)}
                      aria-label="选择所有已运行环境"
                    />
                  </th>
                )}
                <th className="p-4 w-16">Status</th>
                <th className="p-4 w-[30%]">Profile Name</th>
                <th className="p-4 hidden md:table-cell w-[28%]">Notes</th>
                <th className="p-4 w-[24%]">Proxy</th>
                <th className="p-4 text-right w-[11rem] whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={tableColumnCount} className="p-8 text-center text-slate-500">Loading profiles...</td></tr>}
              {!loading && visibleProfiles.length === 0 && (
                <tr>
                  <td colSpan={tableColumnCount} className="p-8 text-center text-slate-500">
                    {isRunningView ? '当前没有已运行环境。' : "No profiles generated yet. Click 'New Profile' to start."}
                  </td>
                </tr>
              )}

              {visibleProfiles.map(profile => (
                <tr key={profile.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors group">
                  {isRunningView && (
                    <td className="p-4 text-center">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                        checked={selectedRunningProfileIds.includes(profile.id)}
                        onChange={event => handleSelectProfile(profile.id, event.target.checked)}
                        aria-label={`选择 ${profile.name}`}
                      />
                    </td>
                  )}
                  <td className="p-4 text-center">
                    <div className={`w-3 h-3 rounded-full mx-auto ${profile.status === 'running' ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]' : 'bg-slate-300'}`}></div>
                  </td>
                  <td className="p-4 min-w-0">
                    <div className="font-medium text-slate-800">{profile.name}</div>
                    <div
                      className="text-xs text-slate-400 font-mono mt-1 max-w-full flex items-center gap-1 cursor-pointer group/copyid transition-colors hover:text-indigo-500"
                      onClick={() => { navigator.clipboard.writeText(profile.id); alert(`Profile ID 已经复制到剪贴板！\n${profile.id}`); }}
                      title="点击一键复制 Profile ID 给 Python 调用"
                    >
                      <span className="truncate">ID: {profile.id}</span>
                      <Copy size={12} className="opacity-0 group-hover/copyid:opacity-100 transition-opacity" />
                    </div>
                  </td>
                  <td className="p-4 text-slate-500 text-sm hidden md:table-cell break-words whitespace-normal min-w-0 align-top">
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
                  <td className="p-4 text-right space-x-2 w-[11rem] whitespace-nowrap">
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
