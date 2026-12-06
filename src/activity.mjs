// The Rich Presence payload for one moment.
export function buildActivity(state, { config, tunnelUrl = null, version, tip }) {
  const base = tunnelUrl && version !== undefined ? `${tunnelUrl}/v${version}` : null;
  const large = base ? `${base}/${state.hhmm}.gif` : config.fallbackLargeImage;
  const small = base ? `${base}/small.png` : config.fallbackSmallImage;
  const assets = {};
  if (large) { assets.large_image = large; assets.large_text = `${state.label} ${state.zone}`; }
  if (small) { assets.small_image = small; assets.small_text = tip; }
  const start = config.timer === 'birth' ? state.birthMs : config.timer === 'hour' ? state.hourStart : undefined;
  return {
    details: state.progressText,
    ...(start !== undefined ? { timestamps: { start } } : {}),
    ...(Object.keys(assets).length ? { assets } : {}),
  };
}
