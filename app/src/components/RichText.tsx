// Text with tappable #hashtags (open the hashtag's page) and @mentions (open that profile), like TikTok.
import { router } from 'expo-router';
import type { StyleProp, TextStyle } from 'react-native';
import { useAccount } from '../lib/account';
import { openMention } from '../lib/waves';
import { T } from './ui';

const PARTS = /(#[\p{L}\p{N}_]{1,40}|@[A-Za-z0-9._]{1,30})/gu;

export function RichText({ text, size = 14, style, numberOfLines, color, onLines, tail, more }: { /** Told how it broke into lines. */ onLines?: (lines: string[]) => void; /** After the text: "… " and a softer word. */ tail?: string; more?: string; text: string; size?: number; style?: StyleProp<TextStyle>; numberOfLines?: number; color?: string }) {
  const account = useAccount();
  const pieces = String(text || '').split(PARTS);
  return (
    <T size={size} numberOfLines={numberOfLines} onTextLayout={onLines ? (e: any) => onLines((e.nativeEvent.lines || []).map((l: any) => String(l.text))) : undefined} style={[{ writingDirection: 'auto' as any }, color ? { color } : null, style]}>
      {pieces.map((piece, i) => {
        if (/^#/.test(piece)) return <T key={i} size={size} weight="bold" style={color ? { color } : undefined} onPress={() => router.push({ pathname: '/wave-tag', params: { tag: piece.slice(1) } })}>{piece}</T>;
        if (/^@/.test(piece)) return <T key={i} size={size} weight="bold" style={color ? { color } : undefined} onPress={() => openMention(piece.slice(1), account.token, router.push)}>{piece}</T>;
        return piece;
      })}
      {tail}{more ? <T size={size} weight="medium" style={{ color: 'rgba(255,255,255,0.6)' }}>{more}</T> : null}
    </T>
  );
}
