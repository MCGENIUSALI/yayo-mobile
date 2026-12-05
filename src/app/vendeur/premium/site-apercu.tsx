import { ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { siteTheme } from '@/domain/minisite';
import { Screen } from '@/ui/Layout';
import { MiniSiteView } from '@/ui/MiniSite';
import { premiumGate } from '@/ui/PremiumGate';
import { useSiteEditor } from '@/ui/SiteEditor';
import { TopAppBar } from '@/ui/TopAppBar';

/** Aperçu plein écran du brouillon : exactement ce que verra le client après « Publier ». */
export default function SitePreviewFull() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const e = useSiteEditor();
  const gate = premiumGate(e.mine, 'Aperçu');
  if (gate) return gate;
  const t = siteTheme(e.site);
  return (
    <Screen background={t.bg.bg}>
      <TopAppBar title="Aperçu · brouillon" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View>
          <MiniSiteView
            site={e.site}
            shop={{
              name: e.view.name,
              initials: e.view.initials,
              logo: e.d.logo ?? e.view.logo,
              rating: e.view.rating,
              slogan: e.d.slogan,
            }}
            heroImage={e.d.banner}
            items={e.items}
            collections={e.collections}
            videos={e.videos}
            about={{
              story: e.d.storyText || undefined,
              hours: e.d.hoursText || undefined,
            }}
            width={width}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}
