// 插畫（SVG 原始碼，建置時讀入）。外層 display: contents，版面上等於直接放 <svg>。
import hero from '../styles/art-hero.svg';
import logo from '../styles/art-logo.svg';

const ART = { hero, logo };
export const Art = ({ name, onClick }: { name: keyof typeof ART; onClick?: (e: React.MouseEvent) => void }) =>
  <span style={{ display: 'contents' }} onClick={onClick} dangerouslySetInnerHTML={{ __html: ART[name].trim() }} />;
