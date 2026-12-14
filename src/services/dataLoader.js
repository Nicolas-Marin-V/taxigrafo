/**
 * Loads and caches decoupled JSON game data from ./data/.
 */

const cache = new Map();

async function fetchJson(relativePath) {
  if (cache.has(relativePath)) {
    return cache.get(relativePath);
  }

  const response = await fetch(relativePath);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} loading ${relativePath}`);
  }
  const data = await response.json();
  cache.set(relativePath, data);
  return data;
}

/**
 * Loads all core JSON data files required by the game.
 */
export async function loadGameData() {
  const [config, zones, radio, levels, events] = await Promise.all([
    fetchJson('./data/config.json'),
    fetchJson('./data/zones.json'),
    fetchJson('./data/radio.json'),
    fetchJson('./data/levels.json'),
    fetchJson('./data/events.json')
  ]);

  return { config, zones, radio, levels, events };
}
