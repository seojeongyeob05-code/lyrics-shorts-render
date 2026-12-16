# "위 식" 문제 독립화 검증: 문제에 새로 적은 식과 기존 정답이 맞는지 (대입 + sympy 다른 풀이)
import sympy as sp
x, y, t, s, C = sp.symbols('x y t s C')
X, Y = sp.symbols('X Y')
# 02: 교점 (2,1)
assert sp.solve([x + y - 3, x - y - 1], [x, y]) == {x: 2, y: 1}
# 03: 완전성, 퍼텐셜, C
M, N = 2*x + y, x + 2*y; assert sp.diff(M, y) == sp.diff(N, x)
u = x**2 + x*y + y**2; assert sp.diff(u, x) == M and sp.diff(u, y) == N and u.subs({x: 1, y: 1}) == 3
# 04: mu = x 를 곱하면 완전
M, N = x**2 + y**2 + x, x*y; assert sp.simplify((M_ := x*M).diff(y) - (x*N).diff(x)) == 0
# 05: y' + y/x = x -> x^2/3 + C/x
xp = sp.symbols('xp', positive=True); f = sp.Function('f')
yy = xp**2/3 + C/xp; assert sp.simplify(yy.diff(xp) + yy/xp - xp) == 0
print(sp.dsolve(f(xp).diff(xp) + f(xp)/xp - xp))
# 06: u = y^-2 에서 u' - 2u = -2 (y' = y^3 - y 일 때)
yf = sp.Function('yf')(x); uu = yf**-2
expr = sp.diff(uu, x).subs(sp.Derivative(yf, x), yf**3 - yf) - 2*uu + 2
assert sp.simplify(expr) == 0
# 07: 리카티 일반해
yy = sp.sin(x) + 1/(C*sp.cos(x) - sp.sin(x))
assert sp.simplify(yy.diff(x) - (sp.cos(x) - sp.tan(x)*yy + yy**2/sp.cos(x))) == 0
# 18: y''' - 3y'' + 3y' - y = e^x, y_p = x^3 e^x / 6
yp = x**3*sp.exp(x)/6; assert sp.simplify(yp.diff(x, 3) - 3*yp.diff(x, 2) + 3*yp.diff(x) - yp - sp.exp(x)) == 0
# 19a
for yy in [xp, sp.cos(sp.log(xp)), sp.sin(sp.log(xp))]:
    assert sp.simplify(xp**3*yy.diff(xp, 3) + 2*xp**2*yy.diff(xp, 2) + xp*yy.diff(xp) - yy) == 0
# 19b, 19c
L = lambda yy: sp.simplify(xp**3*yy.diff(xp, 3) - 3*xp**2*yy.diff(xp, 2) + 6*xp*yy.diff(xp) - 6*yy)
assert all(L(k) == 0 for k in [xp, xp**2, xp**3])
W = sp.Matrix([[k.diff(xp, i) for k in [xp, xp**2, xp**3]] for i in range(3)]).det(); assert sp.simplify(W - 2*xp**3) == 0
assert sp.simplify(L(xp**4/6) - xp**4) == 0
# 22: 부분분수 A = 2, 해 2 - 2cos 2t
print(sp.apart(8/(s*(s**2 + 4)), s))
tt = sp.symbols('tt', positive=True)
assert sp.simplify(sp.inverse_laplace_transform(8/(s*(s**2 + 4)), s, tt) - (2 - 2*sp.cos(2*tt))) == 0
# 24: y(2pi) = 3, 해를 직접 확인 (t >= pi 구간: 1 + 2cos t)
g = sp.Function('g'); sol = sp.dsolve(g(t).diff(t, 2) + g(t) - 1, ics={g(sp.pi): -1, g(t).diff(t).subs(t, sp.pi): 0})
print(sol); assert sp.simplify(sol.rhs - (1 + 2*sp.cos(t))) == 0 and sol.rhs.subs(t, 2*sp.pi) == 3
print('verify_wi OK')
