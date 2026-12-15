import type { VercelRequest, VercelResponse } from '@vercel/node';
import { buildNpcPrompt } from '../src/live/buildNpcPrompt';

export default function handler(req: VercelRequest, res: VercelResponse) {
  const { missionId } = req.query;
  if (!missionId || typeof missionId !== 'string') {
    return res.status(400).json({ error: 'missionId required' });
  }
  try {
    const { systemInstruction, languageReminder, openingLine, npc, topics, register, challenge, challengeText } = buildNpcPrompt(missionId);
    return res.json({
      systemInstruction,
      languageReminder,
      openingLine,
      voiceName: npc.voice,
      npcRoleDe: npc.role.de,
      npcRoleEn: npc.role.en,
      topics,
      register,
      challenge,
      challengeText,
    });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
}
