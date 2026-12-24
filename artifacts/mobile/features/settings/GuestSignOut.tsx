import React from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "@/components/ui";

/** A guest who signs out loses their progress for good, so saving it is the first choice. */
export function GuestSignOut({ visible, onSave, onSignOut, onCancel }: {
  visible: boolean; onSave: () => void; onSignOut: () => void; onCancel: () => void;
}) {
  const { t } = useTranslation();
  return <ConfirmDialog testID="guest-sign-out" visible={visible} title={t("settingsV2.out")} message={t("settingsV2.guestWarn")}
    confirmLabel={t("settingsAccount.save.title")} onConfirm={onSave}
    other={{ label: t("settingsAccount.outAnyway"), onPress: onSignOut }}
    cancelLabel={t("settingsV2.cancel")} onCancel={onCancel} />;
}
