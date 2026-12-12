const emojiApiKey = '9a1e14f2e06ccf39ed1fef646e3f1c3ff1ee4357';

export async function getEmojis(): Promise<string[]> {
  const response = await fetch(`https://emoji-api.com/emojis?access_key=${emojiApiKey}`);
  if (!response.ok) throw new Error('Emoji catalog unavailable');
  const data = await response.json();
  return Array.isArray(data) ? [...new Set<string>(data.flatMap(item => typeof item?.character === 'string' ? [item.character] : []))] : [];
}
