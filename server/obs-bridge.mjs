import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {Meter, OBSMeters} = require('../public/celestial/audio-reactive.js');
export class AudioBridge extends EventEmitter {
  constructor({enabled = true, password = process.env.OBS_PASSWORD || ''} = {}) {
    super(); this.available = enabled; this.password = password;
    this.meter = new Meter(); this.desktopMeter = new Meter(); this.info = {status: enabled ? 'AUDIO OFF' : 'AUDIO DISABLED FOR TEST', sources: [], sourceUuids: []};
    this.values = {level: 0, swell: 0, accent: 0};
    if (enabled) {
      this.interval = setInterval(() => {
        if (!this.config?.enabled) return;
        const now = performance.now() / 1000;
        this.values = {...this.meter.step(.05, now), waterfall: this.meter.waterfallStep(.05, now), desktopWaterfall: this.desktopMeter.waterfallStep(.05, now)};
        this.emit('audio', this.values);
      }, 50);
      this.interval.unref();
    }
  }
  configure(config, force = false) {
    const previous = this.config; this.config = structuredClone(config);
    this.meter.source = config.source; this.meter.strength = config.strength;
    if (previous?.source !== config.source) this.meter.silence();
    const desktopSource = config.desktopSource?.trim() || 'Desktop Audio';
    if (this.desktopMeter.source !== desktopSource) this.desktopMeter.silence();
    this.desktopMeter.source = desktopSource; this.desktopMeter.strength = config.strength;
    if (!this.available) return;
    if (force || !previous || previous.url !== config.url || previous.enabled !== config.enabled) {
      if (this.client) this.client.destroy();
      if (previous && previous.url !== config.url) this.password = '';
      this.client = null; this.meter.silence(); this.desktopMeter.silence();
      if (!config.enabled) { this.setInfo({status: 'AUDIO OFF', sources: [], sourceUuids: []}); return; }
      this.client = new OBSMeters({url: config.url, password: this.password, meter: this.meter,
        onMeters: (inputs, now) => this.desktopMeter.ingest(inputs, now),
        onStatus: status => {
          if (status === 'LIVE OBS AUDIO') this.setInfo({status});
          else { this.desktopMeter.silence(); this.setInfo({status, sources: [], sourceUuids: []}); }
        },
        onSources: (sources, sourceUuids) => this.setInfo({sources, sourceUuids})});
      this.client.connect();
    }
  }
  setInfo(partial) { this.info = {...this.info, ...partial}; this.emit('info', structuredClone(this.info)); }
  reconnect(password) { this.password = password; this.configure(this.config, true); }
  destroy() { clearInterval(this.interval); this.client?.destroy(); this.password = ''; this.meter.reset(); this.desktopMeter.reset(); }
}
