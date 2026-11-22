// zlib 互換の CRC-32（多項式 0xedb88320）。

const POLYNOMIAL = 0xedb88320;

const CRC_TABLE = createTable();

export function crc32(bytes: Uint8Array): number
{
  let c = 0xffffffff;
  for(let i = 0; i < bytes.length; i++)
  {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function createTable(): Uint32Array
{
  const table = new Uint32Array(256);
  for(let n = 0; n < 256; n++)
  {
    let c = n;
    for(let k = 0; k < 8; k++)
    {
      c = ((c & 1) ? (POLYNOMIAL ^ (c >>> 1)) : (c >>> 1));
    }
    table[n] = c >>> 0;
  }
  return table;
}
