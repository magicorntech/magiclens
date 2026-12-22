import { describe, expect, it } from 'vitest'
import { clusterGroupOf, groupClustersByProvider } from './clusterGroups'

const c = (customName: string, endpoint?: string, contextName = customName) => ({ customName, contextName, endpoint })

describe('clusterGroupOf', () => {
  it('detects managed providers from the endpoint', () => {
    expect(clusterGroupOf(c('prod', 'https://ABC.gr7.eu-west-1.eks.amazonaws.com'))).toBe('aws')
    expect(clusterGroupOf(c('prod', 'https://prod-dns-1234.hcp.westeurope.azmk8s.io:443'))).toBe('azure')
    expect(clusterGroupOf(c('gke_proj_europe-west1_prod', 'https://34.1.2.3'))).toBe('gcp')
    expect(clusterGroupOf(c('prod', 'https://cb1234.cn-hangzhou.cs.aliyuncs.com:6443'))).toBe('alibaba')
    expect(clusterGroupOf(c('prod', 'https://abc.c1.gra9.k8s.ovh.net'))).toBe('ovh')
    expect(clusterGroupOf(c('prod', 'https://api.prod.myhuaweicloud.com:5443'))).toBe('huawei')
  })

  it('reads OpenShift before the cloud it runs on', () => {
    expect(clusterGroupOf(c('ocp', 'https://api.lab.example.com:6443', 'default/api-lab-example-com:6443/kube:admin'))).toBe(
      'openshift'
    )
    expect(clusterGroupOf(c('rosa', 'https://api.rosa.ab12.p1.openshiftapps.com:6443'))).toBe('openshift')
    expect(clusterGroupOf(c('aro', 'https://api.x.westeurope.aroapp.io:6443'))).toBe('openshift')
  })

  it('puts unrecognised clusters in other', () => {
    expect(clusterGroupOf(c('kind-dev', 'https://127.0.0.1:6443'))).toBe('other')
    expect(clusterGroupOf(c('on-prem'))).toBe('other')
  })
})

describe('groupClustersByProvider', () => {
  it('orders groups AWS, Azure, GCP, then other, keeps list order and skips empty groups', () => {
    const list = [
      c('kind-dev', 'https://127.0.0.1:6443'),
      c('gke_p_z_b', 'https://34.1.2.3'),
      c('eks-a', 'https://a.eks.amazonaws.com'),
      c('aks-a', 'https://a.azmk8s.io'),
      c('eks-b', 'https://b.eks.amazonaws.com')
    ]
    const groups = groupClustersByProvider(list)
    expect(groups.map((g) => g.id)).toEqual(['aws', 'azure', 'gcp', 'other'])
    expect(groups[0].clusters.map((x) => x.customName)).toEqual(['eks-a', 'eks-b'])
    expect(groups[3].clusters.map((x) => x.customName)).toEqual(['kind-dev'])
  })

  it('returns no groups for an empty list', () => {
    expect(groupClustersByProvider([])).toEqual([])
  })
})
