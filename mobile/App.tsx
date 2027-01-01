import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Linking, Platform, Share, StyleSheet, View } from 'react-native';
import { getLocales } from 'expo-localization';
import { addNetworkStateListener } from 'expo-network';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { lockState, PAGE_SCRIPT, readMessage } from './src/bridge';
import { handOver } from './src/files';
import { HOME, isOurs, mayOpenOutside } from './src/links';
import { Notice } from './src/Notice';
import { toLang, words } from './src/texts';
import { useLock } from './src/useLock';

void SplashScreen.preventAutoHideAsync();

export default function App() {
  return (
    <SafeAreaProvider>
      <CarHub />
    </SafeAreaProvider>
  );
}

function CarHub() {
  const web = useRef<WebView<object>>(null);
  const canGoBack = useRef(false);
  const [page, setPage] = useState({ color: '#f3f3f9', dark: false, lang: toLang(getLocales()[0]?.languageCode) });
  const [offline, setOffline] = useState(false);
  // A link of CarHub pressed in a message opens here, not at the home page.
  const [start, setStart] = useState<string | null>(null);
  const lock = useLock(words('locked', page.lang).title);

  useEffect(() => {
    Linking.getInitialURL().then((url) => setStart(url && isOurs(url) ? url : HOME), () => setStart(HOME));
  }, []);

  const goTo = useCallback((url: string) => web.current?.injectJavaScript(`location.href = ${JSON.stringify(url)}; true;`), []);
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => isOurs(url) && goTo(url));
    return () => sub.remove();
  }, [goTo]);

  // Never a white screen for ever: the splash goes away by itself after 8 seconds.
  const ready = useCallback(() => void SplashScreen.hideAsync(), []);
  useEffect(() => {
    const timer = setTimeout(ready, 8000);
    return () => clearTimeout(timer);
  }, [ready]);
  useEffect(() => {
    if (lock.shut && lock.ready) ready();
  }, [lock.shut, lock.ready, ready]);

  const again = useCallback(() => {
    setOffline(false);
    web.current?.reload();
  }, []);
  useEffect(() => {
    if (!offline) return;
    const sub = addNetworkStateListener((s) => s.isInternetReachable && again());
    return () => sub.remove();
  }, [offline, again]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!canGoBack.current || offline || lock.shut) return false;
      web.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, [offline, lock.shut]);

  const tell = useCallback((what: 'file' | 'link') => {
    const w = words(what, page.lang);
    Alert.alert(w.title, w.text, [{ text: w.button }]);
  }, [page.lang]);

  const outside = useCallback((url: string) => {
    if (mayOpenOutside(url)) Linking.openURL(url).catch(() => tell('link'));
  }, [tell]);

  const tellLock = useCallback(() => web.current?.injectJavaScript(lockState(lock.can, lock.on)), [lock.can, lock.on]);
  useEffect(tellLock, [tellLock]);

  const onMessage = (e: WebViewMessageEvent) => {
    // Only our own pages may talk to the app.
    if (!isOurs(e.nativeEvent.url)) return;
    const m = readMessage(e.nativeEvent.data);
    if (!m) return;
    if (m.type === 'page') setPage({ color: m.color, dark: m.dark, lang: toLang(m.lang) });
    if (m.type === 'file') handOver(m.name, m.mime, m.data).catch(() => tell('file'));
    if (m.type === 'problem') tell('file');
    if (m.type === 'open') (isOurs(m.url) ? goTo : outside)(m.url);
    if (m.type === 'lock') void lock.change(m.on);
    if (m.type === 'share') {
      const text = [m.text ?? m.title, m.url].filter(Boolean).join('\n');
      if (text) Share.share({ message: text }).catch(() => undefined);
    }
  };

  return (
    <SafeAreaView style={[styles.all, { backgroundColor: page.color }]}>
      <StatusBar style={page.dark ? 'light' : 'dark'} />
      {start && lock.ready && (
        <WebView<object>
          ref={web}
          source={{ uri: start }}
          style={{ backgroundColor: page.color }}
          applicationNameForUserAgent="CarHubApp/1"
          injectedJavaScriptBeforeContentLoaded={PAGE_SCRIPT}
          onMessage={onMessage}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={(r) => {
            // Small frames inside a page (a map, the check against robots) are part of the page.
            if (r.isTopFrame === false || r.url === 'about:blank' || isOurs(r.url)) return true;
            outside(r.url);
            return false;
          }}
          setSupportMultipleWindows={false}
          onNavigationStateChange={(s) => { canGoBack.current = s.canGoBack; }}
          onLoadEnd={() => { ready(); tellLock(); }}
          onError={() => { setOffline(true); ready(); }}
          onFileDownload={({ nativeEvent }) => outside(nativeEvent.downloadUrl)}
          onContentProcessDidTerminate={() => web.current?.reload()}
          onRenderProcessGone={() => web.current?.reload()}
          sharedCookiesEnabled
          pullToRefreshEnabled
          allowsBackForwardNavigationGestures
          allowsInlineMediaPlayback
          automaticallyAdjustContentInsets={false}
          textZoom={100}
          mixedContentMode="never"
          webviewDebuggingEnabled={__DEV__}
          // The big "loading" wheel is not needed: the page draws its own.
          startInLoadingState={false}
          bounces={Platform.OS === 'ios'}
        />
      )}
      {offline && <Notice {...words('offline', page.lang)} dark={page.dark} onPress={again} />}
      {lock.shut && (
        <View style={StyleSheet.absoluteFill}>
          <Notice {...words('locked', page.lang)} dark={page.dark} onPress={() => void lock.open()} />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ all: { flex: 1 } });
