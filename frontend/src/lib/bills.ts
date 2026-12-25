import api from './api';

/** Saves the paper as "2026-0001.pdf". */
export async function downloadBill(bill: { id: string; number: string }): Promise<void> {
  const { data } = await api.get<Blob>(`/bills/${bill.id}/pdf`, { responseType: 'blob', timeout: 60_000 });
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${bill.number}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
