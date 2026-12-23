/* Offline Quran storage. Data is saved locally after an explicit user action. */
(function (window) {
  var DB_NAME = 'redro-islamic-offline';
  var DB_VERSION = 1;
  var SURAH_STORE = 'surahs';
  var AUDIO_CACHE = 'redro-quran-audio-v1';
  var INTERFACE_CACHE = 'redro-interface-assets-v1';

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error('indexeddb-unavailable'));
      var request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = function () {
        if (!request.result.objectStoreNames.contains(SURAH_STORE)) request.result.createObjectStore(SURAH_STORE, { keyPath: 'number' });
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error('indexeddb-open-failed')); };
    });
  }
  function putSurah(record) {
    try { validateSurahBatch([record]); }
    catch (error) { return Promise.reject(error); }
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(SURAH_STORE, 'readwrite');
        tx.objectStore(SURAH_STORE).put(record);
        tx.oncomplete = function () { db.close(); resolve(record); };
        tx.onerror = function () { db.close(); reject(tx.error || new Error('indexeddb-write-failed')); };
      });
    });
  }
  function validateSurahBatch(records) {
    if (!Array.isArray(records) || records.length > 114) throw new Error('invalid-surah-batch');
    var seen = {};
    records.forEach(function (record) {
      if (!record || !Number.isInteger(record.number) || record.number < 1 || record.number > 114 ||
          seen[record.number] || typeof record.name !== 'string' || record.name.length > 100 ||
          !Array.isArray(record.ayahs) || record.ayahs.length < 1 || record.ayahs.length > 300) {
        throw new Error('invalid-surah-record');
      }
      seen[record.number] = true;
      record.ayahs.forEach(function (ayah, index) {
        if (!ayah || ayah.numberInSurah !== index + 1 ||
            typeof ayah.text !== 'string' || !ayah.text.trim() || ayah.text.length > 5000 ||
            (ayah.translation !== undefined && (typeof ayah.translation !== 'string' || ayah.translation.length > 5000)) ||
            (ayah.number !== undefined && (!Number.isInteger(ayah.number) || ayah.number < 1))) {
          throw new Error('invalid-surah-ayah');
        }
      });
    });
  }
  function replaceSurahs(records) {
    try { validateSurahBatch(records); }
    catch (error) { return Promise.reject(error); }
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx;
        try {
          tx = db.transaction(SURAH_STORE, 'readwrite');
          var store = tx.objectStore(SURAH_STORE);
          store.clear();
          records.forEach(function (record) { store.put(record); });
        } catch (error) {
          if (tx) tx.abort();
          db.close();
          reject(error);
          return;
        }
        tx.oncomplete = function () { db.close(); resolve(records.length); };
        tx.onabort = function () { db.close(); reject(tx.error || new Error('indexeddb-replace-aborted')); };
        tx.onerror = function () { db.close(); };
      });
    });
  }
  function getSurah(number) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var req = db.transaction(SURAH_STORE, 'readonly').objectStore(SURAH_STORE).get(number);
        req.onsuccess = function () { db.close(); resolve(req.result || null); };
        req.onerror = function () { db.close(); reject(req.error); };
      });
    });
  }
  function getAllSurahs() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var req = db.transaction(SURAH_STORE, 'readonly').objectStore(SURAH_STORE).getAll();
        req.onsuccess = function () { db.close(); resolve(req.result || []); };
        req.onerror = function () { db.close(); reject(req.error); };
      });
    });
  }
  function cacheAudio(url, response) {
    if (!window.caches) return Promise.resolve();
    return caches.open(AUDIO_CACHE).then(function (cache) { return cache.put(url, response); });
  }
  function getCachedAudio(url) {
    if (!window.caches) return Promise.resolve(null);
    return caches.open(AUDIO_CACHE).then(function (cache) { return cache.match(url); }).then(function (response) {
      return response ? response.blob().then(function (blob) { return URL.createObjectURL(blob); }) : null;
    });
  }
  function cacheInterfaceAssets(urls) {
    if (!window.caches) return Promise.reject(new Error('cache-unavailable'));
    return caches.open(INTERFACE_CACHE).then(function (cache) {
      return Promise.all(urls.map(function (url) { return fetch(url).then(function (response) { if (!response.ok) throw new Error('resource-download-failed'); return cache.put(url, response); }); }));
    });
  }
  function getInterfaceAssetCount() {
    if (!window.caches) return Promise.resolve(0);
    return caches.open(INTERFACE_CACHE).then(function (cache) { return cache.keys(); }).then(function (requests) { return requests.length; });
  }
  function clearOffline() {
    var dbPromise = openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(SURAH_STORE, 'readwrite');
        tx.objectStore(SURAH_STORE).clear();
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onerror = function () { db.close(); reject(tx.error); };
      });
    });
    var cachePromise = window.caches ? caches.delete(AUDIO_CACHE) : Promise.resolve();
    var interfacePromise = window.caches ? caches.delete(INTERFACE_CACHE) : Promise.resolve();
    return Promise.all([dbPromise, cachePromise, interfacePromise]);
  }
  window.RedroOffline = {
    putSurah: putSurah,
    replaceSurahs: replaceSurahs,
    getSurah: getSurah,
    getAllSurahs: getAllSurahs,
    cacheAudio: cacheAudio,
    getCachedAudio: getCachedAudio,
    cacheInterfaceAssets: cacheInterfaceAssets,
    getInterfaceAssetCount: getInterfaceAssetCount,
    clearOffline: clearOffline,
    audioCacheName: AUDIO_CACHE
  };
}(window));
