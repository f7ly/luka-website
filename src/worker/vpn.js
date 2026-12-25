// A new account isn't opened over a VPN. What tells is the network the request comes out of: a VPN's own, a server
// company's (where VPNs run), or Tor, rather than a phone company or a home line. Only for opening an account: signing in
// to one that exists works from anywhere. An unknown network is let through.
const NETWORKS = new Set([
  // VPN companies, and the networks most of them rent
  9009, 16247, 42973, 212238, 60068, 136787, 207137, 147049, 141039, 272096, 39351, 209103, 62371, 208172, 51852, 206092, 13335, 11878, 62240, 25369, 58065, 206264, 202425, 50304, 212815,
  // servers for rent
  20473, 14061, 16276, 24940, 213230, 212317, 215859, 63949, 16509, 14618, 396982, 8075, 31898, 45102, 37963, 132203, 45090, 55990, 47583, 60781, 28753, 30633, 7203, 59253, 395954, 32613, 396190, 27411, 396362, 19148, 394380, 205544, 393886,
  49981, 43350, 53667, 36352, 8100, 40676, 55286, 46562, 46844, 20860, 29802, 32097, 12876, 51167, 40021, 141995, 197540, 54290, 35913, 42831, 33070, 19994, 27357,
]);
const NAMES = /\bvpn|\bproxy|hosting\b|hostinger|\bvps\b|datacamp|\bm247\b|packethub|\bproton ag\b|leaseweb|contabo|hetzner|digitalocean|\bdata ?cent(?:er|re)s?\b|dedicated servers?\b/i;

export const NO_VPN = 'Turn off your VPN to create an account.';
export function overVpn(request) {
  const cf = request.cf || {};
  return String(cf.country || '').toUpperCase() === 'T1' || NETWORKS.has(Number(cf.asn)) || NAMES.test(String(cf.asOrganization || ''));
}
