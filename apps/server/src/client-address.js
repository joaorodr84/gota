import { BlockList, isIP } from 'node:net';

/**
 * Builds the function that says which address a request came from.
 *
 * X-Forwarded-For is a header anyone can send, so it is read only when the connection itself comes
 * from a proxy we were told about (GOTA_TRUSTED_PROXIES, addresses or CIDR ranges). Even then the
 * last entry is used, not the first: the proxy appends the address it saw, while everything before
 * it was written by the visitor. Anything unreadable falls back to the connection's own address,
 * which can only make the lock stricter.
 */
export function clientAddressReader(trusted = []) {
  const proxies = new BlockList();
  for (const entry of trusted) {
    const [address, prefix] = entry.split('/');
    const type = isIP(address) === 6 ? 'ipv6' : 'ipv4';
    if (!isIP(address)) throw new Error(`GOTA_TRUSTED_PROXIES: "${entry}" is not an address or range.`);
    if (prefix === undefined) proxies.addAddress(address, type);
    else proxies.addSubnet(address, Number(prefix), type);
  }
  const plain = (address) => address?.replace(/^::ffff:/i, '');

  return (request) => {
    const peer = plain(request.socket.remoteAddress) ?? 'unknown';
    const type = isIP(peer) === 6 ? 'ipv6' : 'ipv4';
    if (!isIP(peer) || !proxies.check(peer, type)) return peer;
    const forwarded = String(request.headers['x-forwarded-for'] ?? '').split(',').pop().trim();
    return isIP(forwarded) ? forwarded : peer;
  };
}
