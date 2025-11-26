function findPrivacyPolicyURL() {
  const anchors = Array.from(document.querySelectorAll("a[href]"));

  const privacyLink = anchors.find(a => {
    const href = a.href.toLowerCase();
    const text = a.innerText.toLowerCase();

    return (
      href.includes("privacy") ||
      href.includes("policy") ||
      text.includes("privacy policy") ||
      text.includes("privacy")
    );
  });

  return privacyLink ? privacyLink.href : null;
}

// Send the result back to background or popup
//const policyURL = findPrivacyPolicyURL();
//chrome.runtime.sendMessage({ type: "PRIVACY_POLICY_FOUND", policyURL });


