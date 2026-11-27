import React from 'react';
import { ActivityIndicator, StatusBar, Text, View } from 'react-native';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { AppProvider, useApp } from './src/store';
import { colors } from './src/theme';
import { Icon } from './src/ui';
import LoginScreen from './src/screens/LoginScreen';
import TodayScreen from './src/screens/TodayScreen';
import BookingScreen from './src/screens/BookingScreen';
import PricesScreen from './src/screens/PricesScreen';
import CustomersScreen from './src/screens/CustomersScreen';
import ReportsScreen from './src/screens/ReportsScreen';
import SettingsScreen from './src/screens/SettingsScreen';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const NAV_THEME = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.gold,
    background: colors.bg,
    card: colors.bgDeep,
    text: colors.text,
    border: colors.border,
    notification: colors.gold,
  },
};

const tabs = [
  { name: 'Hoje', component: TodayScreen, icon: 'calendar' },
  { name: 'Agendar', component: BookingScreen, icon: 'plus' },
  { name: 'Valores', component: PricesScreen, icon: 'tag' },
  { name: 'Clientes', component: CustomersScreen, icon: 'users' },
  { name: 'Mais', component: ReportsScreen, icon: 'chart' },
];

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => {
        const item = tabs.find((x) => x.name === route.name);
        return {
          headerShown: false,
          tabBarActiveTintColor: colors.goldBright,
          tabBarInactiveTintColor: colors.textMute,
          tabBarStyle: {
            height: 64,
            paddingTop: 7,
            paddingBottom: 8,
            backgroundColor: colors.bgDeep,
            borderTopColor: colors.border,
            borderTopWidth: 1,
            elevation: 14,
          },
          tabBarLabelStyle: { fontSize: 10, fontWeight: '700', marginTop: 1 },
          tabBarIcon: ({ color }) => <Icon name={item ? item.icon : 'dot'} color={color} size={20} />,
        };
      }}
    >
      {tabs.map((tab) => <Tab.Screen key={tab.name} name={tab.name} component={tab.component} />)}
    </Tab.Navigator>
  );
}

function RootNavigator() {
  const { ready, user } = useApp();
  if (!ready) {
    return <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.gold} size="large" /><Text style={{ color: colors.textDim, marginTop: 12 }}>Bruno Souza</Text></View>;
  }
  return (
    <NavigationContainer theme={NAV_THEME}>
      <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
        {!user ? <Stack.Screen name="Login" component={LoginScreen} /> : <>
          <Stack.Screen name="Main" component={MainTabs} />
          <Stack.Screen name="Relatorios" component={ReportsScreen} options={{ presentation: 'card' }} />
          <Stack.Screen name="Configuracoes" component={SettingsScreen} options={{ presentation: 'card' }} />
        </>}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar barStyle="light-content" backgroundColor={colors.bg} />
        <ExpoStatusBar style="light" backgroundColor={colors.bg} />
        <RootNavigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}



