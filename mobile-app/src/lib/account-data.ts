import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { api } from './api';

/** Fetches the user's own data and opens the system share sheet with it as a JSON file. */
export async function exportMyData(token: string): Promise<void> {
  const data = await api<unknown>('/api/me/export', { token });
  const file = new File(Paths.cache, 'edushift-du-lieu-cua-toi.json');
  file.create({ overwrite: true });
  file.write(JSON.stringify(data, null, 2));
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Thiết bị không hỗ trợ chia sẻ tệp. Hãy dùng bản web để tải dữ liệu.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: 'Dữ liệu EduShift của tôi',
    UTI: 'public.json',
  });
}
