export function Logo({ size = 40 }: { size?: number }) {
  return (
    <div className="logo">
      <img src="/logo.svg" width={size} height={size} alt="" />
      <span className="logo-word">Prompt Harem</span>
    </div>
  );
}
