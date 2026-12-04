import { CormorantGaramond_500Medium, CormorantGaramond_500Medium_Italic } from '@expo-google-fonts/cormorant-garamond';
import { Fraunces_400Regular, Fraunces_400Regular_Italic } from '@expo-google-fonts/fraunces';
import { BebasNeue_400Regular } from '@expo-google-fonts/bebas-neue';
import { Fredoka_500Medium } from '@expo-google-fonts/fredoka';
import { Inter_700Bold } from '@expo-google-fonts/inter';
import { PlayfairDisplay_700Bold } from '@expo-google-fonts/playfair-display';
import { Manrope_400Regular, Manrope_700Bold } from '@expo-google-fonts/manrope';
import { Sora_300Light, Sora_400Regular } from '@expo-google-fonts/sora';
import { Syne_700Bold } from '@expo-google-fonts/syne';
import { useFonts } from 'expo-font';

/**
 * Polices des templates Premium (US-33b). Chargées seulement sur les pages qui
 * en ont besoin, pour ne pas ralentir l'ouverture de l'app. En attendant, le
 * texte s'affiche en Inter.
 */
export function useTemplateFonts(): boolean {
  const [loaded, error] = useFonts({
    CormorantGaramond_500Medium,
    CormorantGaramond_500Medium_Italic,
    Fraunces_400Regular,
    Fraunces_400Regular_Italic,
    Manrope_400Regular,
    Manrope_700Bold,
    Sora_300Light,
    Sora_400Regular,
    Syne_700Bold,
    BebasNeue_400Regular,
    Fredoka_500Medium,
    Inter_700Bold,
    PlayfairDisplay_700Bold,
  });
  return loaded || !!error;
}
