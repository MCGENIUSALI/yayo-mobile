import { BebasNeue_400Regular } from '@expo-google-fonts/bebas-neue';
import { CormorantGaramond_500Medium, CormorantGaramond_500Medium_Italic } from '@expo-google-fonts/cormorant-garamond';
import { Fraunces_400Regular, Fraunces_400Regular_Italic, Fraunces_600SemiBold } from '@expo-google-fonts/fraunces';
import { Fredoka_500Medium, Fredoka_600SemiBold } from '@expo-google-fonts/fredoka';
import { Inter_700Bold } from '@expo-google-fonts/inter';
import { Manrope_400Regular, Manrope_700Bold } from '@expo-google-fonts/manrope';
import { PlayfairDisplay_700Bold } from '@expo-google-fonts/playfair-display';
import { Sora_300Light, Sora_400Regular } from '@expo-google-fonts/sora';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { Syne_700Bold } from '@expo-google-fonts/syne';
import { useFonts } from 'expo-font';

/**
 * Polices des boutiques Premium (mises en page et mini-site). Chargées seulement sur
 * les pages qui en ont besoin, pour ne pas ralentir l'ouverture de l'app. En
 * attendant, le texte s'affiche en Inter.
 */
export function useTemplateFonts(): boolean {
  const [loaded, error] = useFonts({
    CormorantGaramond_500Medium,
    CormorantGaramond_500Medium_Italic,
    Fraunces_400Regular,
    Fraunces_400Regular_Italic,
    Fraunces_600SemiBold,
    Manrope_400Regular,
    Manrope_700Bold,
    Sora_300Light,
    Sora_400Regular,
    Syne_700Bold,
    BebasNeue_400Regular,
    Fredoka_500Medium,
    Fredoka_600SemiBold,
    Inter_700Bold,
    PlayfairDisplay_700Bold,
    SpaceGrotesk_700Bold,
  });
  return loaded || !!error;
}
