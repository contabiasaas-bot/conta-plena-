import { useState } from 'react';

export default function App() {
  const [previewUrl] = useState<string>(() => `/contaplena.html?v=${Date.now()}`);

  return (
    <div className="w-full max-w-[100vw] h-screen h-dvh overflow-hidden bg-[#0b110e]">
      <iframe
        src={previewUrl}
        title="ContaPlena — Portal Contábil"
        className="block w-full max-w-full h-full border-0 bg-[#0b110e]"
      />
    </div>
  );
}
