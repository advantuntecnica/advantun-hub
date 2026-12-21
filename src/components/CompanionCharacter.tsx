import React from 'react';
import type { CompanionCharacterId, CompanionMood } from '../../shared/types';
import { ClippyCharacter } from './ClippyCharacter';
import { MerlinCharacter } from './MerlinCharacter';

interface CompanionCharacterProps {
  character: CompanionCharacterId;
  mood: CompanionMood;
  hovered?: boolean;
  busy?: boolean;
  size?: number;
  className?: string;
}

export const CompanionCharacter: React.FC<CompanionCharacterProps> = ({
  character,
  mood,
  hovered = false,
  busy = false,
  size = 96,
  className = '',
}) => {
  if (character === 'merlin') {
    return <MerlinCharacter mood={mood} hovered={hovered} busy={busy} size={size} className={className} />;
  }
  return <ClippyCharacter mood={mood} hovered={hovered} busy={busy} size={size} className={className} />;
};
