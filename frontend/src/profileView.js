export const PROFILE_VIEW_ALL = 'all';
export const PROFILE_VIEW_RUNNING = 'running';

export function getVisibleProfiles(profiles, profileView) {
  if (profileView === PROFILE_VIEW_RUNNING) {
    return profiles.filter(profile => profile.status === 'running');
  }

  return profiles;
}

export function getSelectableRunningProfileIds(profiles) {
  return getVisibleProfiles(profiles, PROFILE_VIEW_RUNNING).map(profile => profile.id);
}

export function getBatchCloseButtonState(selectedCount, isClosing) {
  return {
    disabled: selectedCount === 0 || isClosing,
    label: isClosing ? '正在结束...' : '结束选中环境'
  };
}
