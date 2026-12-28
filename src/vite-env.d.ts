/// <reference types="vite/client" />
declare module 'virtual:page-data' {
  const data: import('./page-data.ts').PageData;
  export default data;
}
