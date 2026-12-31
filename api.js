const API = import.meta.env.VITE_API_URL || "http://localhost:4000";

export async function passkeyRequest(path, token, body = {}) {
  const response = await fetch(`${API}/api/passkeys/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Passkey request failed");
  return data;
}