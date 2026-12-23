import { useState } from "react";

import LoadingButton from "../../../components/LoadingButton";
import Section from "../../../components/Section";
import Text from "../../../components/Text";
import { api } from "../../../services/apis/api";
import { alertMessage } from "../../../services/redux/modules/message/reducer";
import { useAppDispatch } from "../../../services/redux/tools";
import SettingLine from "../SettingLine";

import settingsStyles from "../index.module.css";

export default function Sessions() {
  const dispatch = useAppDispatch();
  const [working, setWorking] = useState(false);

  const logoutOthers = async () => {
    setWorking(true);
    try {
      await api.logoutOthers();
      dispatch(
        alertMessage({
          level: "success",
          message: "Logged out on all other devices",
        }),
      );
    } catch (e) {
      console.error(e);
      dispatch(
        alertMessage({
          level: "error",
          message: "Could not log out the other devices",
        }),
      );
    }
    setWorking(false);
  };

  return (
    <Section title="Logins">
      <Text element="p" size="normal" greyed className={settingsStyles.intro}>
        For a lost device, or a browser you forgot to log out of. The share link
        keeps working.
      </Text>
      <SettingLine
        left="Other devices"
        right={
          <LoadingButton loading={working} onClick={() => void logoutOthers()}>
            Log out
          </LoadingButton>
        }
      />
    </Section>
  );
}
