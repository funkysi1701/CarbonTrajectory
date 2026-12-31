// Keep credentials out of the household and plan JSON. The browser can still use
// the stored key from this origin, so remembering details is for trusted profiles.
function credentialsTransaction(mode, operation) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('ct.octopus', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('credentials');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const transaction = db.transaction('credentials', mode);
        const request = operation(transaction.objectStore('credentials'));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = () => reject(transaction.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export async function loadCredentials() {
  const saved = await credentialsTransaction('readonly', store => store.get('octopus'));
  if (!saved) return null;
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: saved.iv }, saved.key, saved.data);
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function saveCredentials(account, apiKey) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new TextEncoder().encode(JSON.stringify({ account, apiKey }));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
  await credentialsTransaction('readwrite', store => store.put({ key, iv, data }, 'octopus'));
}

export function forgetCredentials() {
  return credentialsTransaction('readwrite', store => store.delete('octopus'));
}
