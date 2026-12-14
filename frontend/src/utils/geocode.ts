import client from '../api/client'

// Geocoding goes through the backend proxy (/api/geocode/*): one server-side
// User-Agent, shared rate limit and on-disk cache — never call Nominatim directly.
export async function reverseGeocode(lat: number, lon: number): Promise<string | undefined> {
  try {
    const { data } = await client.get('/geocode/reverse', { params: { lat, lon } })
    return (data?.display_name as string) || undefined
  } catch {
    return undefined
  }
}
