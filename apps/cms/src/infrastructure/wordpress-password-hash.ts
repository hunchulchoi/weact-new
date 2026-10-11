import 'server-only';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { compare } from 'bcryptjs';
const ALPHABET = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
function equal(a: string, b: string): boolean { const left = Buffer.from(a), right = Buffer.from(b); return left.length === right.length && timingSafeEqual(left, right); }
function encoded64(bytes: Buffer): string {
    let output = '', i = 0;
    while (i < bytes.length) {
        let value = bytes[i++]!;
        output += ALPHABET[value & 63];
        if (i < bytes.length)
            value |= bytes[i]! << 8;
        output += ALPHABET[(value >> 6) & 63];
        if (i++ >= bytes.length)
            break;
        if (i < bytes.length)
            value |= bytes[i]! << 16;
        output += ALPHABET[(value >> 12) & 63];
        if (i++ >= bytes.length)
            break;
        output += ALPHABET[(value >> 18) & 63];
    }
    return output;
}
/** Core wp_check_password compatibility, not wp_authenticate's trim/filter stack.
 * No WP/PHP calls. Unknown/custom/high-work hashes deny, without falling back. */
export async function verifyWordPressPassword(password: string, storedHash: string): Promise<boolean> {
    if (typeof password !== 'string' || !password || password.length > 4096 || !password.isWellFormed() || Buffer.byteLength(password) > 4096 || typeof storedHash !== 'string' || storedHash.length > 255 || !/^[\x20-\x7e]+$/.test(storedHash))
        return false;
    if (storedHash.length <= 32) {
        if (storedHash.length !== 32 || !/^[a-f0-9]{32}$/.test(storedHash))
            return false;
        return equal(storedHash, createHash('md5').update(password, 'utf8').digest('hex'));
    }
    if (storedHash.startsWith('$P$')) {
        if (storedHash.length !== 34 || !/^\$P\$[./0-9A-Za-z]{31}$/.test(storedHash))
            return false;
        const log = ALPHABET.indexOf(storedHash[3]!);
        if (log < 7 || log > 20)
            return false;
        const bytes = Buffer.from(password, 'utf8');
        let value = createHash('md5').update(storedHash.slice(4, 12), 'ascii').update(bytes).digest();
        for (let i = 0; i < 2 ** log; i++)
            value = createHash('md5').update(value).update(bytes).digest();
        return equal(storedHash, storedHash.slice(0, 12) + encoded64(value));
    }
    const prefixed = storedHash.startsWith('$wp'), bcrypt = prefixed ? storedHash.slice(3) : storedHash;
    if (bcrypt.length !== 60 || !/^\$2[aby]\$(?:0[4-9]|1[0-4])\$[./0-9A-Za-z]{53}$/.test(bcrypt))
        return false;
    // Bare PHP bcrypt uses a C-string; deny embedded NUL rather than assume the
    // JS implementation has identical semantics. Prefixed HMAC has no such limit.
    if (!prefixed && password.includes('\0'))
        return false;
    const value = prefixed ? createHmac('sha384', 'wp-sha384').update(password, 'utf8').digest('base64') : password;
    return compare(value, bcrypt);
}
