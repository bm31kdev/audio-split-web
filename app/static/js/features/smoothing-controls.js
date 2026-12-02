import { getSmoothingOptions, setSmoothingOptions } from './smoothing-state.js?v=1.8.10';

export function createSmoothingControls({ getTrackCount, onChange, t }) {
  const modal = document.querySelector('#smoothTracksModal');
  const intensity = modal?.querySelector('#smoothIntensity');
  const intensityValue = modal?.querySelector('#smoothIntensityValue');
  const clarity = modal?.querySelector('#smoothPreserveClarity');
  const transients = modal?.querySelector('#smoothPreserveTransients');
  const status = modal?.querySelector('#smoothStatus');
  const apply = modal?.querySelector('#smoothApply');
  const remove = modal?.querySelector('#smoothRemove');
  if (!modal || !intensity || !clarity || !transients || !apply || !remove) return () => {};

  const sync = () => {
    const options = getSmoothingOptions();
    intensity.value = String(options.intensity);
    if (intensityValue) intensityValue.textContent = `${options.intensity} %`;
    clarity.checked = options.preserveClarity;
    transients.checked = options.preserveTransients;
    apply.hidden = options.enabled;
    remove.hidden = !options.enabled;
    apply.disabled = getTrackCount() === 0;
    modal.classList.toggle('is-applied', options.enabled);
    if (status) status.textContent = t(options.enabled ? 'smooth.active' : 'smooth.previewOnly');
  };
  const updatePreference = () => {
    const options = setSmoothingOptions({
      ...getSmoothingOptions(),
      intensity: intensity.value,
      preserveClarity: clarity.checked,
      preserveTransients: transients.checked,
    });
    if (intensityValue) intensityValue.textContent = `${options.intensity} %`;
    if (options.enabled) onChange(options, 'settings');
  };
  intensity.addEventListener('input', updatePreference);
  clarity.addEventListener('change', updatePreference);
  transients.addEventListener('change', updatePreference);
  apply.addEventListener('click', () => {
    const options = setSmoothingOptions({ ...getSmoothingOptions(), enabled: true });
    sync();
    onChange(options, 'apply');
  });
  remove.addEventListener('click', () => {
    const options = setSmoothingOptions({ ...getSmoothingOptions(), enabled: false });
    sync();
    onChange(options, 'remove');
  });
  sync();
  return sync;
}
