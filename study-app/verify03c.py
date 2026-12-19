# 03강 2회차(해설 재대조) 새 문제 검산: 방법 1 음함수 미분 대입, 방법 2 완전성 조건과 sympy 로 퍼텐셜 직접 구성
import sympy as sp
x, y, a, b = sp.symbols('x y a b')
def solves(F, M, N):
    # F(x,y)=C 가 M dx + N dy = 0 의 해인지: F_x N - F_y M = 0
    return sp.simplify(sp.diff(F, x)*N - sp.diff(F, y)*M) == 0
def potential(M, N):
    u = sp.integrate(M, x); k = sp.integrate(sp.simplify(N - sp.diff(u, y)), y); return sp.simplify(u + k)
# 87
M, N = sp.exp(x) + y, x + sp.exp(-y)
assert sp.diff(M, y) == sp.diff(N, x)
assert solves(sp.exp(x) + x*y - sp.exp(-y), M, N)
for W in [sp.exp(x) + x*y + sp.exp(-y), sp.exp(x) + x*y, sp.exp(x) + 2*x*y - sp.exp(-y)]:
    assert not solves(W, M, N)
print('87 potential:', potential(M, N))
# 92
M, N = x*y**2 - sp.cos(x)*sp.sin(x), (x**2 - 1)*y
assert sp.simplify(sp.diff(M, y) - sp.diff(N, x)) == 0
assert solves(x**2*y**2 - sp.sin(x)**2 - y**2, M, N)
for W in [x**2*y**2 + sp.sin(x)**2 - y**2, x**2*y**2 - sp.sin(x)**2, x**2*y**2 + sp.cos(2*x) - y**2]:
    assert not solves(W, M, N)
P = potential(M, N); print('92 potential:', P)
# 4P 와 정답의 차이가 상수인지 (같은 해 모양)
assert sp.simplify(sp.diff(sp.expand_trig(4*P) - 2*(x**2*y**2 - sp.sin(x)**2 - y**2), x)) == 0
assert sp.simplify(sp.diff(sp.expand_trig(4*P) - 2*(x**2*y**2 - sp.sin(x)**2 - y**2), y)) == 0
# 114
M, N = y**3 + a*x*y**4 - 2*x, b*x*y**2 + 20*x**2*y**3
sol = sp.solve(sp.Poly(sp.expand(sp.diff(M, y) - sp.diff(N, x)), x, y).coeffs(), [a, b]); print('114:', sol)
assert sol == {a: 10, b: 3}
M, N = M.subs(sol), N.subs(sol)
assert solves(x*y**3 + 5*x**2*y**4 - x**2, M, N)
print('verify03c OK')
