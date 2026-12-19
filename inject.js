(() => {
  if (window.__tgCustomPasskeyInjected) return;
  window.__tgCustomPasskeyInjected = true;

  const REQ_EVENT = "__TG_PASSKEY_REQ__";
  const RES_EVENT = "__TG_PASSKEY_RES__";

  const origCredentials = navigator.credentials;
  const origGet = origCredentials?.get?.bind(origCredentials);
  const origCreate = origCredentials?.create?.bind(origCredentials);

  function bufferSourceToBase64Url(input) {
    if (!input) return null;
    const bytes = input instanceof ArrayBuffer
      ? new Uint8Array(input)
      : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function base64UrlToArrayBuffer(b64u) {
    if (!b64u) return null;
    const b64 = b64u.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64u.length + 3) % 4);
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  function sendToExtension(action, payload) {
    return new Promise((resolve, reject) => {
      const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const timer = setTimeout(() => {
        window.removeEventListener("message", onMessage);
        reject(new Error("Passkey extension bridge timeout"));
      }, 15000);

      function onMessage(event) {
        if (event.source !== window || !event.data || event.data.type !== RES_EVENT) return;
        if (event.data.requestId !== requestId) return;
        clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        if (event.data.error) {
          reject(new Error(event.data.error));
        } else {
          resolve(event.data.result);
        }
      }

      window.addEventListener("message", onMessage);
      window.postMessage({ type: REQ_EVENT, requestId, action, payload }, "*");
    });
  }

  if (window.PublicKeyCredential) {
    window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable = async () => true;
    if (typeof window.PublicKeyCredential.isConditionalMediationAvailable === "function") {
      window.PublicKeyCredential.isConditionalMediationAvailable = async () => true;
    }
  }

  function buildAssertionCredential(data) {
    const rawId = base64UrlToArrayBuffer(data.rawIdB64);
    const clientDataJSON = base64UrlToArrayBuffer(data.response.clientDataJSONB64);
    const authenticatorData = base64UrlToArrayBuffer(data.response.authenticatorDataB64);
    const signature = base64UrlToArrayBuffer(data.response.signatureB64);
    const userHandle = data.response.userHandleB64
      ? base64UrlToArrayBuffer(data.response.userHandleB64)
      : null;

    const response = {
      clientDataJSON,
      authenticatorData,
      signature,
      userHandle
    };

    return {
      id: data.id,
      rawId,
      type: "public-key",
      authenticatorAttachment: "platform",
      response,
      getClientExtensionResults: () => ({}),
      toJSON: () => ({
        id: data.id,
        rawId: data.rawIdB64,
        type: "public-key",
        authenticatorAttachment: "platform",
        response: {
          clientDataJSON: data.response.clientDataJSONB64,
          authenticatorData: data.response.authenticatorDataB64,
          signature: data.response.signatureB64,
          userHandle: data.response.userHandleB64 || undefined
        },
        clientExtensionResults: {}
      })
    };
  }

  function buildAttestationCredential(data) {
    const rawId = base64UrlToArrayBuffer(data.rawIdB64);
    const clientDataJSON = base64UrlToArrayBuffer(data.response.clientDataJSONB64);
    const attestationObject = base64UrlToArrayBuffer(data.response.attestationObjectB64);
    const authenticatorData = base64UrlToArrayBuffer(data.response.authenticatorDataB64);
    const publicKey = base64UrlToArrayBuffer(data.response.publicKeySpkiB64);

    const response = {
      clientDataJSON,
      attestationObject,
      getTransports: () => ["internal", "hybrid"],
      getAuthenticatorData: () => authenticatorData,
      getPublicKey: () => publicKey,
      getPublicKeyAlgorithm: () => -7
    };

    return {
      id: data.id,
      rawId,
      type: "public-key",
      authenticatorAttachment: "platform",
      response,
      getClientExtensionResults: () => ({}),
      toJSON: () => ({
        id: data.id,
        rawId: data.rawIdB64,
        type: "public-key",
        authenticatorAttachment: "platform",
        response: {
          clientDataJSON: data.response.clientDataJSONB64,
          attestationObject: data.response.attestationObjectB64,
          transports: ["internal", "hybrid"]
        },
        clientExtensionResults: {}
      })
    };
  }

  if (origCredentials) {
    origCredentials.get = async function (options) {
      if (!options || !options.publicKey) {
        return origGet ? origGet(options) : null;
      }

      const pk = options.publicKey;
      const payload = {
        rpId: pk.rpId || location.hostname,
        origin: location.origin,
        challengeB64: bufferSourceToBase64Url(pk.challenge),
        allowCredentials: (pk.allowCredentials || []).map((c) => ({
          type: c.type,
          idB64: bufferSourceToBase64Url(c.id)
        }))
      };

      const res = await sendToExtension("webauthn_get", payload);
      if (res && res.handled && res.credential) {
        return buildAssertionCredential(res.credential);
      }

      return origGet ? origGet(options) : null;
    };

    origCredentials.create = async function (options) {
      if (!options || !options.publicKey) {
        return origCreate ? origCreate(options) : null;
      }

      const pk = options.publicKey;
      const payload = {
        rp: {
          id: pk.rp?.id || location.hostname,
          name: pk.rp?.name || location.hostname
        },
        user: {
          idB64: bufferSourceToBase64Url(pk.user?.id),
          name: pk.user?.name || "",
          displayName: pk.user?.displayName || ""
        },
        origin: location.origin,
        challengeB64: bufferSourceToBase64Url(pk.challenge),
        pubKeyCredParams: pk.pubKeyCredParams || [],
        excludeCredentials: (pk.excludeCredentials || []).map((c) => ({
          type: c.type,
          idB64: bufferSourceToBase64Url(c.id)
        }))
      };

      const res = await sendToExtension("webauthn_create", payload);
      if (res && res.handled && res.credential) {
        return buildAttestationCredential(res.credential);
      }

      return origCreate ? origCreate(options) : null;
    };
  }
})();
