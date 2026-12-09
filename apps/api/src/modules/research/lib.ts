import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

export function timestampForFileName(date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, '0');

  return [
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('-');
}

export const resolveFileName = (fileName: string) => {
  return resolve(
    process.cwd(),
    'src',
    'modules',
    'research',
    'temp',
    `${fileName}.json`,
  );
};

/** TEMPORARY: reads back a JSON file written by this stage's debug dumps. */
export async function readJsonFile<T>(filePath: string): Promise<T> {
  return JSON.parse(await readFile(filePath, 'utf8')) as T;
}

/** TEMPORARY: reads back a JSON file written by this stage's debug dumps. */
export async function writeJsonFile(
  filePath: string,
  data: object,
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });

  await writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
}
