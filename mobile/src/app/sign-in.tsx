import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSession } from "@/auth/session";
import { source } from "@/data/hooks";
import { layout, radius, space, useTheme } from "@/theme";
import { Banner, Button, Field, Icon, Segmented, Text } from "@/ui/kit";
import { feel } from '@/ui/haptics'

type Method = "email_code" | "totp" | "recovery_code";

const METHOD_TEXT: Record<Method, [string, string]> = {
  email_code: ["Email code", "We sent a 6-digit code to your email."],
  totp: [
    "Authenticator",
    "Enter the 6-digit code from your authenticator app.",
  ],
  recovery_code: [
    "Recovery code",
    "Enter one of the recovery codes you saved.",
  ],
};

export default function SignIn() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { refresh } = useSession();
  const [step, setStep] = useState<"credentials" | "code">("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [methods, setMethods] = useState<Method[]>([]);
  const [method, setMethod] = useState<Method>("email_code");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      feel('failed');
      setError(
        e instanceof Error ? e.message : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const submitCredentials = () =>
    run(async () => {
      const next = await source.signIn(email.trim(), password);
      if (next.kind === "signed_in") return refresh();
      const known = next.methods.filter((m): m is Method => m in METHOD_TEXT);
      setMethods(known.length ? known : ["email_code"]);
      setMethod(known[0] ?? "email_code");
      setStep("code");
    });

  const submitCode = () =>
    run(async () => {
      await source.verify(method, code.trim());
      await refresh();
    });

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: c.background }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <View
          style={{
            flex: 1,
            paddingTop: insets.top + space[12],
            paddingHorizontal: layout.gutter,
            paddingBottom: insets.bottom + space[8],
          }}
        >
          {step === "code" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={12}
              onPress={() => (
                setStep("credentials"),
                setCode(""),
                setError(null)
              )}
              style={{
                position: "absolute",
                top: insets.top + space[2],
                left: layout.gutter,
                height: 44,
                justifyContent: "center",
              }}
            >
              <Icon name="chevron-back" size={26} color={c.text} />
            </Pressable>
          ) : null}
          <View
            style={{
              width: "100%",
              maxWidth: layout.maxContentWidth,
              alignSelf: "center",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: space[3],
                marginBottom: space[10],
              }}
            >
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: radius.pill,
                  backgroundColor: c.accent,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="document-text" size={20} color="#FFFFFF" />
              </View>
              <View>
                <Text v="headline">Title CRM</Text>
                <Text v="footnote" tone="muted">
                  Borassus Infotech
                </Text>
              </View>
            </View>
            <Text v="largeTitle" accessibilityRole="header">
              {step === "credentials" ? "Sign in to your workspace" : "Check it’s you"}
            </Text>
            <Text
              v="subhead"
              tone="muted"
              style={{ marginTop: space[1], marginBottom: space[6] }}
            >
              {step === "credentials"
                ? "Use your work email and password."
                : METHOD_TEXT[method][1]}
            </Text>
            <View style={{ gap: space[4] }}>
              {error ? (
                <Banner
                  tone="danger"
                  icon="alert-circle-outline"
                  text={error}
                />
              ) : null}
              {step === "credentials" ? (
                <>
                  <Field
                    label="Email"
                    value={email}
                    onChange={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoComplete="email"
                    textContentType="username"
                    autoCorrect={false}
                    returnKeyType="next"
                  />
                  <Field
                    label="Password"
                    value={password}
                    onChange={setPassword}
                    secure
                    autoComplete="password"
                    textContentType="password"
                    returnKeyType="go"
                    onSubmitEditing={() =>
                      email && password && void submitCredentials()
                    }
                  />
                  <Button
                    label="Continue"
                    busy={busy}
                    disabled={!email || !password}
                    onPress={() => void submitCredentials()}
                    style={{ marginTop: space[2] }}
                  />
                </>
              ) : (
                <>
                  {methods.length > 1 ? (
                    <Segmented
                      options={methods.map(
                        (m) => [m, METHOD_TEXT[m][0]] as const,
                      )}
                      value={method}
                      onChange={(m) => (setMethod(m), setCode(""))}
                    />
                  ) : null}
                  <Field
                    label="Code"
                    value={code}
                    onChange={setCode}
                    keyboardType={
                      method === "recovery_code" ? "default" : "number-pad"
                    }
                    autoComplete={
                      method === "recovery_code" ? "off" : "one-time-code"
                    }
                    textContentType="oneTimeCode"
                    maxLength={method === "recovery_code" ? 32 : 6}
                    autoFocus
                  />
                  <Button
                    label="Sign in"
                    busy={busy}
                    disabled={code.trim().length < 6}
                    onPress={() => void submitCode()}
                  />
                </>
              )}
            </View>
          </View>
          <View style={{ marginTop: "auto", paddingTop: space[8], gap: space[2], alignItems: "center" }}>
            {source.demo ? (
              <View style={{ backgroundColor: c.surfaceMuted, borderRadius: radius.card, paddingHorizontal: space[4], paddingVertical: space[3], maxWidth: layout.maxContentWidth, width: "100%" }}>
                <Text v="footnote" tone="secondary" style={{ textAlign: "center" }}>
                  Demo: staff@demo, lead@demo, hr@demo or admin@demo with any password, then code 123456.
                </Text>
              </View>
            ) : null}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="lock-closed" size={12} color={c.textMuted} />
              <Text v="caption" tone="muted">
                Two-step sign-in keeps your workspace private
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
