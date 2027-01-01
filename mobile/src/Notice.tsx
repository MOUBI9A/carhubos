import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

/** One clear message on the whole screen, with one button. */
export function Notice({ title, text, button, onPress, dark }: { title: string; text: string; button: string; onPress: () => void; dark: boolean }) {
  const ink = dark ? '#f4f4f8' : '#1d1b26';
  return (
    <View style={[StyleSheet.absoluteFill, styles.box, { backgroundColor: dark ? '#14131a' : '#f3f3f9' }]}>
      <Image source={require('../assets/icon.png')} style={styles.logo} />
      <Text style={[styles.title, { color: ink }]} accessibilityRole="header">{title}</Text>
      <Text style={[styles.text, { color: dark ? '#b9b7c6' : '#5b586b' }]}>{text}</Text>
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}>
        <Text style={styles.buttonText}>{button}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', padding: 32 },
  logo: { width: 72, height: 72, borderRadius: 18, marginBottom: 24 },
  title: { fontSize: 24, fontWeight: '700', textAlign: 'center' },
  text: { fontSize: 17, lineHeight: 25, textAlign: 'center', marginTop: 10, maxWidth: 340 },
  button: { marginTop: 28, minHeight: 52, minWidth: 200, paddingHorizontal: 28, borderRadius: 14, backgroundColor: '#6a3cc8', alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
});
