declare module 'qrcode/lib/core/qrcode.js' {
  interface QRCodeMatrix {
    size: number;
    get(row: number, column: number): number;
  }

  const QRCode: {
    create(value: string, options?: { errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' }): { modules: QRCodeMatrix };
  };

  export default QRCode;
}
