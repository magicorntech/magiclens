export type CloudProviderId = 'aws' | 'gcp' | 'azure' | 'alibaba' | 'huawei' | 'ovh' | 'openshift'

export const CLOUD_PROVIDER_LABELS: Record<CloudProviderId, string> = {
  aws: 'AWS',
  gcp: 'Google Cloud',
  azure: 'Azure',
  alibaba: 'Alibaba Cloud',
  huawei: 'Huawei Cloud',
  ovh: 'OVHcloud',
  openshift: 'OpenShift'
}

// First match wins. OpenShift goes first so ROSA (on AWS) and ARO (on Azure) read as OpenShift,
// the platform the user actually works with, rather than the cloud underneath it.
const RULES: { id: CloudProviderId; test: RegExp }[] = [
  {
    id: 'openshift',
    test: /openshift|openshiftapps\.com|aroapp\.io|\bocp[-_./]|\bocp\b|kube:admin/
  },
  {
    id: 'huawei',
    test: /myhuaweicloud\.com|huaweicloud|\.huawei\.com|\bcce[-_./]|ccestack/
  },
  {
    id: 'alibaba',
    test: /aliyuncs\.com|aliyun|alibabacloud|alibaba/
  },
  {
    id: 'ovh',
    test: /\.ovh\.net|ovhcloud|\bovh\b/
  },
  {
    id: 'aws',
    test: /eks\.amazonaws\.com|amazonaws\.com|arn:aws:eks|aws-iam-authenticator|eksctl|\.eks\.|\baws\b/
  },
  {
    id: 'azure',
    test: /azmk8s\.io|\.azure\.com|login\.microsoftonline\.com|kubelogin|\baks[-_./]|\bazure\b/
  },
  {
    id: 'gcp',
    test: /container\.googleapis\.com|cloud\.google\.com|gke-gcloud-auth-plugin|\bgke_|\.gke\.|googleapis\.com|\bgke\b|\bgcp\b/
  }
]

/** Infer managed Kubernetes provider from kubeconfig server, context, and exec hints. */
export function detectCloudProvider(...parts: Array<string | undefined | null>): CloudProviderId | null {
  const hay = parts.filter(Boolean).join('\n').toLowerCase()
  if (!hay.trim()) return null
  for (const rule of RULES) {
    if (rule.test.test(hay)) return rule.id
  }
  return null
}
